using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Module.Catalog.FrontStore.Services;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Checkouts.Services;
using VibeCommerce.Module.Checkouts.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Inventory.Models;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Pos.Services;
using VibeCommerce.Module.Pricing.BackOffice.Services;
using VibeCommerce.Module.Pricing.BackOffice.ViewModels;
using VibeCommerce.Module.ShoppingCart.Services;
using Xunit;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>Price lists: who pays which price, from the cart to the order and at the counter.</summary>
[Collection(PosCollection.Name)]
public class PriceListTests(PosApiFactory factory)
{
    private static async Task<CustomerGroup> Group(VibeDbContext db, params User[] members)
    {
        var group = new CustomerGroup { Name = $"Nhóm {Guid.NewGuid():N}", IsActive = true };
        foreach (var member in members)
        {
            group.Users.Add(new CustomerGroupUser { UserId = member.Id });
        }

        db.Add(group);
        await db.SaveChangesAsync();
        return group;
    }

    private static PriceListForm Form(CustomerGroup group, params (Product Product, decimal Price)[] prices) => new()
    {
        Name = $"Bảng giá {Guid.NewGuid():N}",
        IsForEveryone = group == null,
        CustomerGroupIds = group == null ? [] : [group.Id],
        Items = [.. prices.Select(x => new PriceListItemForm(x.Product.Id, x.Price))]
    };

    private static async Task<decimal> CartPrice(IServiceProvider services, User customer, Product product)
    {
        var carts = services.GetRequiredService<ICartService>();
        var cart = await carts.GetCartDetails(customer.Id);
        if (cart?.Items.Any(x => x.ProductId == product.Id) != true)
        {
            Assert.True((await carts.AddToCart(customer.Id, product.Id, 1)).Success);
            cart = await carts.GetCartDetails(customer.Id);
        }

        return cart.Items.Single(x => x.ProductId == product.Id).CalculatedProductPrice.Price;
    }

    [Fact]
    public async Task Members_of_the_group_pay_the_list_price_from_the_cart_to_the_order()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var lists = services.New<PriceListAdminService>();
            var product = await TestData.Product(db, 100_000);
            var (dealer, other) = (await TestData.Customer(db), await TestData.Customer(db));
            var group = await Group(db, dealer);
            var id = (await lists.Create(Form(group, (product, 80_000)))).Value;

            Assert.Equal((80_000m, 100_000m), (await CartPrice(services, dealer, product), await CartPrice(services, other, product)));

            var checkout = await services.GetRequiredService<ICheckoutService>().Create(dealer.Id, dealer.Id, [new CartItemToCheckoutVm { ProductId = product.Id, Quantity = 3 }], null);
            Assert.Equal(240_000, (await services.GetRequiredService<ICheckoutService>().GetCheckoutDetails(checkout.Id)).OrderTotal);
            var address = await TestData.SeededAddress(db);
            var order = await services.GetRequiredService<IOrderService>().CreateOrder(checkout.Id, "CashOnDelivery", 0, null, address, address, OrderStatus.New,
                new OrderCreateOptions { InStoreShipping = true, AttachAffiliate = false });
            Assert.True(order.Success, order.Error);
            Assert.Equal((300_000m, 60_000m, 240_000m), (order.Value.SubTotal, order.Value.DiscountAmount, order.Value.OrderTotal));

            // Switched off, deleted group membership or a list that is over: back to the public price.
            var form = (await lists.Get(id)).Form;
            form.EndOn = DateTimeOffset.UtcNow.AddMinutes(-1);
            Assert.True((await lists.Update(id, form)).Success);
            Assert.Equal(100_000, await CartPrice(services, dealer, product));
            (form.StartOn, form.EndOn) = (DateTimeOffset.UtcNow.AddHours(1), null);
            Assert.True((await lists.Update(id, form)).Success);
            Assert.Equal(100_000, await CartPrice(services, dealer, product));
            form.StartOn = null;
            Assert.True((await lists.Update(id, form)).Success);
            Assert.Equal(80_000, await CartPrice(services, dealer, product));
            group.IsDeleted = true;
            await db.SaveChangesAsync();
            Assert.Equal(100_000, await CartPrice(services, dealer, product));
        });
    }

    [Fact]
    public async Task Only_prices_below_the_public_one_are_the_shoppers_own()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var lists = services.New<PriceListAdminService>();
            var customer = await TestData.Customer(db);
            var group = await Group(db, customer);
            var (own, everyones, hidden) = (await TestData.Product(db, 100_000), await TestData.Product(db, 100_000), await TestData.Product(db, 100_000));
            hidden.IsPublished = false;
            await db.SaveChangesAsync();
            await lists.Create(Form(group, (own, 80_000), (everyones, 90_000), (hidden, 50_000)));
            await lists.Create(Form(null, (everyones, 70_000)));

            var catalog = services.New<StoreCatalogService>();
            long[] ids = [own.Id, everyones.Id, hidden.Id];
            Assert.Empty(await catalog.GetOwnPrices(ids));
            Assert.Empty(await catalog.GetOwnPrices([]));

            var http = services.GetRequiredService<IHttpContextAccessor>();
            var before = http.HttpContext;
            http.HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, customer.Id.ToString())], "test")) };
            try
            {
                var price = Assert.Single(await catalog.GetOwnPrices(ids));
                Assert.Equal((own.Id, 80_000m, 100_000m), (price.Key, price.Value.Price, price.Value.OldPrice));
            }
            finally
            {
                http.HttpContext = before;
            }
        });
    }

    [Fact]
    public async Task The_lowest_price_wins_and_a_list_never_makes_a_product_dearer()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var lists = services.New<PriceListAdminService>();
            var customer = await TestData.Customer(db);
            var group = await Group(db, customer);
            var cheap = await TestData.Product(db, 100_000);
            var onSale = await TestData.Product(db, 100_000);
            onSale.SpecialPrice = 60_000;
            onSale.SpecialPriceStart = DateTimeOffset.UtcNow.AddDays(-1);
            onSale.SpecialPriceEnd = DateTimeOffset.UtcNow.AddDays(1);
            var dearer = await TestData.Product(db, 100_000);
            await db.SaveChangesAsync();
            await lists.Create(Form(group, (cheap, 80_000), (onSale, 70_000), (dearer, 120_000)));
            await lists.Create(Form(null, (cheap, 75_000)));
            Assert.Equal((75_000m, 60_000m, 100_000m), (await CartPrice(services, customer, cheap), await CartPrice(services, customer, onSale), await CartPrice(services, customer, dearer)));
        });
    }

    [Fact]
    public async Task A_variant_takes_its_own_price_else_the_one_of_its_product()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var lists = services.New<PriceListAdminService>();
            var customer = await TestData.Customer(db);
            var (parent, small, large) = (await TestData.Product(db, 100_000), await TestData.Product(db, 100_000), await TestData.Product(db, 150_000));
            parent.HasOptions = true;
            db.Add(new ProductLink { Product = parent, LinkedProduct = small, LinkType = ProductLinkType.Super });
            db.Add(new ProductLink { Product = parent, LinkedProduct = large, LinkType = ProductLinkType.Super });
            await db.SaveChangesAsync();
            var id = (await lists.Create(Form(await Group(db, customer), (parent, 90_000), (large, 140_000)))).Value;
            Assert.Equal((90_000m, 140_000m), (await CartPrice(services, customer, small), await CartPrice(services, customer, large)));

            // The editor shows the product once, with its variants; the product page shows the list.
            var detail = await lists.Get(id);
            var row = Assert.Single(detail.Products);
            Assert.Equal((parent.Id, 2), (row.Id, row.Variants.Count));
            Assert.Equal((90_000m, 140_000m), Assert.Single((await lists.ListForProduct(parent.Id)).Select(x => (x.MinPrice, x.MaxPrice))));
        });
    }

    [Fact]
    public async Task A_sale_for_everyone_reaches_the_cash_registers()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var lists = services.New<PriceListAdminService>();
            var catalog = services.GetRequiredService<IPosCatalogService>();
            var warehouseId = db.Set<Warehouse>().OrderBy(x => x.Id).First(x => x.IsActive && x.VendorId == null).Id;
            var (sale, dealers) = (await TestData.Product(db, 100_000), await TestData.Product(db, 100_000));
            var since = DateTimeOffset.UtcNow;
            await lists.Create(Form(await Group(db), (dealers, 50_000)));
            var id = (await lists.Create(Form(null, (sale, 70_000)))).Value;

            var changed = (await catalog.GetCatalog(warehouseId, since)).Products.ToDictionary(x => x.Id);
            Assert.Equal((70_000m, 70_000m), (changed[sale.Id].CurrentPrice, changed[sale.Id].SpecialPrice));
            Assert.Equal((100_000m, (decimal?)null), (changed[dealers.Id].CurrentPrice, changed[dealers.Id].SpecialPrice));

            since = DateTimeOffset.UtcNow;
            Assert.True((await lists.Delete(id)).Success);
            Assert.Equal(100_000, (await catalog.GetCatalog(warehouseId, since)).Products.Single(x => x.Id == sale.Id).CurrentPrice);
        });
    }

    [Fact]
    public async Task A_list_needs_someone_to_be_for_and_sound_prices()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var lists = services.New<PriceListAdminService>();
            var product = await TestData.Product(db, 100_000);
            async Task Refused(Action<PriceListForm> change)
            {
                var form = Form(null, (product, 90_000));
                change(form);
                Assert.False((await lists.Create(form)).Success);
            }

            await Refused(x => x.IsForEveryone = false);
            await Refused(x => (x.IsForEveryone, x.CustomerGroupIds) = (false, [long.MaxValue]));
            await Refused(x => (x.StartOn, x.EndOn) = (DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddDays(-1)));
            await Refused(x => x.Items = [new(product.Id, 0)]);
            await Refused(x => x.Items = [new(product.Id, 1), new(product.Id, 2)]);
            await Refused(x => x.Items = [new(long.MaxValue, 1)]);
            Assert.False((await lists.Delete(long.MaxValue)).Success);
        });
    }
}
