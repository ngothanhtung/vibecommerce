using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Catalog.Services;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Pricing.Services;

namespace VibeCommerce.Module.Orders.BackOffice.Services;

/// <summary>Orders saved before they are finished (see <see cref="DraftOrder"/>); <see cref="IAdminCheckoutService.PlaceOrder"/> turns one into an order.</summary>
public interface IDraftOrderAdminService
{
    Task<SmartTableResult<DraftOrderGridItem>> GetGrid(SmartTableParam param);

    Task<Result<DraftOrderDetail>> Get(long id);

    Task<Result<long>> Create(DraftOrderForm form);

    Task<Result> Update(long id, DraftOrderForm form);

    Task<Result> Delete(long id);
}

public class DraftOrderAdminService(
    IRepository<DraftOrder> draftRepository,
    IRepository<Product> productRepository,
    IRepository<User> userRepository,
    IProductPricingService pricing,
    ICouponService couponService,
    IMediaService mediaService,
    IBackOfficeContext backOffice) : IDraftOrderAdminService
{
    private const string AlreadyOrdered = "This draft has become an order.";

    private readonly IRepository<DraftOrder> _draftRepository = draftRepository;
    private readonly IRepository<Product> _productRepository = productRepository;
    private readonly IRepository<User> _userRepository = userRepository;
    private readonly IProductPricingService _pricing = pricing;
    private readonly ICouponService _couponService = couponService;
    private readonly IMediaService _mediaService = mediaService;
    private readonly IBackOfficeContext _backOffice = backOffice;

    public Task<SmartTableResult<DraftOrderGridItem>> GetGrid(SmartTableParam param)
    {
        var filter = param.ReadFilter<DraftOrderGridFilter>();
        var done = string.Equals(filter.State, "done", StringComparison.OrdinalIgnoreCase);
        var query = _draftRepository.Query().Where(x => done ? x.CompletedOn != null : x.CompletedOn == null);
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var term = filter.Search.Trim();
            var number = long.TryParse(term.TrimStart('#'), out var n) ? n : -1;
            var byText = query.WhereContainsTextInAny(term, x => x.Customer.FullName, x => x.Customer.Email, x => x.Note).Select(x => x.Id);
            var phone = TextSearch.PhoneDigits(term);
            query = query.Where(x => x.Id == number || byText.Contains(x.Id)
                || (phone != null && x.Customer.PhoneNumber.Replace(" ", "").Replace(".", "").Replace("-", "").Contains(phone)));
        }

        return Task.FromResult(query.ToSmartTableResult(param, x => new DraftOrderGridItem
        {
            Id = x.Id,
            CustomerName = x.Customer.FullName,
            CustomerPhone = x.Customer.PhoneNumber,
            ItemCount = x.ItemCount,
            EstimatedTotal = x.EstimatedTotal,
            Note = x.Note,
            CreatedBy = x.CreatedBy.FullName,
            LatestUpdatedOn = x.LatestUpdatedOn,
            OrderId = x.OrderId
        }));
    }

    public async Task<Result<DraftOrderDetail>> Get(long id)
    {
        var draft = await _draftRepository.Query().AsNoTracking().Include(x => x.CreatedBy).FirstOrDefaultAsync(x => x.Id == id);
        if (draft == null)
        {
            return Result.Fail<DraftOrderDetail>(ResultErrors.NotFound);
        }

        var form = VibeJson.Deserialize<DraftOrderForm>(draft.Data) ?? new DraftOrderForm();
        var customer = await Customers().Where(x => x.Id == form.CustomerId)
            .Select(x => new UserQuickSearchItem(x.Id, x.FullName, x.Email, x.PhoneNumber)).FirstOrDefaultAsync();
        var products = await Products(form);
        var prices = await _pricing.GetCustomerPrices(form.CustomerId, products.Keys);
        return Result.Ok(new DraftOrderDetail(draft.Id, form, customer,
            [.. form.Items.Where(x => products.ContainsKey(x.ProductId)).Select(x => products[x.ProductId])
                .Select(x => new DraftOrderProduct(x.Id, x.Name, x.Sku, _pricing.CalculateProductPrice(x, prices).Price, _mediaService.GetThumbnailUrl(x.ThumbnailImage), CanOrder(x)))],
            draft.CreatedOn, draft.CreatedBy.FullName, draft.CompletedOn, draft.OrderId));
    }

    public async Task<Result<long>> Create(DraftOrderForm form)
    {
        var draft = new DraftOrder { CreatedById = (await _backOffice.GetUser()).Id };
        var written = await Write(draft, form);
        if (!written.Success)
        {
            return Result.Fail<long>(written.Error);
        }

        _draftRepository.Add(draft);
        await _draftRepository.SaveChangesAsync();
        return Result.Ok(draft.Id);
    }

    public async Task<Result> Update(long id, DraftOrderForm form)
    {
        var draft = await _draftRepository.Query().FirstOrDefaultAsync(x => x.Id == id);
        if (draft == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        if (draft.CompletedOn != null)
        {
            return Result.Fail(AlreadyOrdered);
        }

        var written = await Write(draft, form);
        if (written.Success)
        {
            await _draftRepository.SaveChangesAsync();
        }

        return written;
    }

    public async Task<Result> Delete(long id)
    {
        var draft = await _draftRepository.Query().FirstOrDefaultAsync(x => x.Id == id);
        if (draft == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        _draftRepository.Remove(draft);
        await _draftRepository.SaveChangesAsync();
        return Result.Ok();
    }

    private IQueryable<User> Customers() => _userRepository.Query().Where(x => x.AccountType == AccountType.Customer && !x.IsDeleted);

    private static bool CanOrder(Product product) => product.IsPublished && !product.IsDeleted && product.IsAllowToOrder && !product.IsCallForPricing && !product.HasOptions;

    private async Task<Dictionary<long, Product>> Products(DraftOrderForm form)
    {
        var ids = form.Items.Select(x => x.ProductId).ToList();
        return await _productRepository.Query().AsNoTracking().Include(x => x.ThumbnailImage).Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id);
    }

    private async Task<Result> Write(DraftOrder draft, DraftOrderForm form)
    {
        form.Items = [.. form.Items.Where(x => x.Quantity > 0).GroupBy(x => x.ProductId)
            .Select(g => new DraftOrderLine { ProductId = g.Key, Quantity = Math.Min(g.Sum(x => x.Quantity), 100_000) })];
        if (form.CustomerId == null && form.Items.Count == 0)
        {
            return Result.Fail("Pick a customer or at least one product before saving the draft.");
        }

        if (form.CustomerId != null && !await Customers().AnyAsync(x => x.Id == form.CustomerId))
        {
            return Result.Fail("The customer does not exist or was deleted.");
        }

        var products = await Products(form);
        form.Items = [.. form.Items.Where(x => products.ContainsKey(x.ProductId))];
        var prices = await _pricing.GetCustomerPrices(form.CustomerId, products.Keys);
        var lines = form.Items.Select(x => new CartItemForCoupon { ProductId = x.ProductId, Quantity = x.Quantity, Price = _pricing.CalculateProductPrice(products[x.ProductId], prices).Price }).ToList();
        var discount = lines.Count == 0 ? null : await _couponService.Validate(form.CustomerId ?? 0, form.CouponCode, new CartInfoForCoupon { Items = lines });

        draft.CustomerId = form.CustomerId;
        draft.Data = VibeJson.Serialize(form);
        draft.ItemCount = form.Items.Sum(x => x.Quantity);
        draft.EstimatedTotal = Math.Max(0, lines.Sum(x => x.Price.Value * x.Quantity) - (discount == null ? 0 : discount.ProductDiscountAmount + discount.OrderDiscountAmount));
        draft.Note = string.IsNullOrWhiteSpace(form.OrderNote) ? null : form.OrderNote.Trim();
        draft.LatestUpdatedOn = DateTimeOffset.UtcNow;
        return Result.Ok();
    }
}
