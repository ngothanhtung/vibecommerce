using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Module.Checkouts.Services;
using VibeCommerce.Module.Checkouts.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Pricing.BackOffice.Services;
using VibeCommerce.Module.Pricing.BackOffice.ViewModels;
using VibeCommerce.Module.Pricing.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>"Buy X get Y" from the admin form to the order.</summary>
[Collection(PosCollection.Name)]
public class BuyXGetYTests(PosApiFactory factory)
{
    [Fact]
    public async Task The_gift_is_free_on_its_order_line()
    {
        await factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var discounts = services.New<CartRuleAdminService>();
            var customer = await TestData.Customer(db);
            var (shirt, socks) = (await TestData.Product(db, 200_000), await TestData.Product(db, 30_000));
            var form = new CartRuleForm
            {
                Name = $"Mua 2 tặng 1 {Guid.NewGuid():N}",
                IsActive = true,
                DiscountType = DiscountType.BuyXGetY,
                UsePercentage = true,
                DiscountPercentage = 100,
                BuyQuantity = 2,
                GetQuantity = 1,
                Products = [new CartRuleProductVm { Id = shirt.Id }]
            };
            Assert.False((await discounts.Create(form)).Success);
            form.GetProducts = [new CartRuleProductVm { Id = socks.Id }];
            var created = await discounts.Create(form);
            Assert.True(created.Success, created.Error);
            db.ChangeTracker.Clear();

            var saved = await discounts.Get(created.Value);
            Assert.Equal((2, 1, false, shirt.Id, socks.Id), (saved.BuyQuantity, saved.GetQuantity, saved.GetsSameProducts, saved.Products.Single().Id, saved.GetProducts.Single().Id));

            var checkouts = services.GetRequiredService<ICheckoutService>();
            var checkout = await checkouts.Create(customer.Id, customer.Id,
                [new CartItemToCheckoutVm { ProductId = shirt.Id, Quantity = 2 }, new CartItemToCheckoutVm { ProductId = socks.Id, Quantity = 2 }], null);
            Assert.Equal(430_000, (await checkouts.GetCheckoutDetails(checkout.Id)).OrderTotal);

            var address = await TestData.SeededAddress(db);
            var order = await services.GetRequiredService<IOrderService>().CreateOrder(checkout.Id, "CashOnDelivery", 0, null, address, address, OrderStatus.New,
                new OrderCreateOptions { InStoreShipping = true, AttachAffiliate = false });
            Assert.True(order.Success, order.Error);
            Assert.Equal((430_000m, saved.Name), (order.Value.OrderTotal, order.Value.CouponRuleName));
            Assert.Equal(30_000, order.Value.OrderItems.Single(x => x.ProductId == socks.Id).DiscountAmount);
            Assert.Equal(1, await db.Set<CartRuleUsage>().CountAsync(x => x.CartRuleId == created.Value && x.OrderId == order.Value.Id));

            // Another type leaves nothing of the promotion behind.
            saved.DiscountType = DiscountType.AssignedToProducts;
            saved.DiscountPercentage = 10;
            saved.IsActive = false;
            Assert.True((await discounts.Update(created.Value, saved)).Success);
            db.ChangeTracker.Clear();
            var rule = await db.Set<CartRule>().Include(x => x.Products).Include(x => x.GetProducts).SingleAsync(x => x.Id == created.Value);
            Assert.Equal((0, 0, 1, 0), (rule.BuyQuantity, rule.GetQuantity, rule.Products.Count, rule.GetProducts.Count));
        });
    }
}
