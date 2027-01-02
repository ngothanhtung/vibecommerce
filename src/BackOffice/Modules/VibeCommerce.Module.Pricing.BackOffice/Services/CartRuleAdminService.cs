using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Web;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Catalog.Services;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Pricing.BackOffice.ViewModels;
using VibeCommerce.Module.Pricing.Models;

namespace VibeCommerce.Module.Pricing.BackOffice.Services;

/// <summary>
/// Discounts (nopCommerce style: order total, products, categories, brands, shipping), their coupon, limits and
/// requirements, and their usage history.
/// </summary>
public interface ICartRuleAdminService
{
    SmartTableResult<CartRuleListItem> GetGrid(SmartTableParam param);

    Task<CartRuleForm> Get(long id);

    /// <summary>Creates the discount and returns its id.</summary>
    Task<Result<long>> Create(CartRuleForm model);

    Task<Result> Update(long id, CartRuleForm model);

    /// <summary>Fails when the discount has been used by an order.</summary>
    Task<Result> Delete(long id);

    SmartTableResult<CartRuleUsageListItem> GetUsageGrid(SmartTableParam param);

    /// <summary>
    /// Selling prices now (special price applied, as in the cart) of products, with their variants' range: what a
    /// product discount is computed on.
    /// </summary>
    Task<IList<CartRuleProductPrice>> GetProductPrices(IReadOnlyCollection<long> productIds);
}

public class CartRuleAdminService(
    IRepository<CartRule> cartRuleRepository,
    IRepository<CartRuleUsage> cartRuleUsageRepository,
    IRepository<Coupon> couponRepository,
    IRepository<Product> productRepository,
    IRepository<ProductLink> productLinkRepository,
    IProductPricingService productPricingService,
    IMediaService mediaService) : ICartRuleAdminService
{
    private readonly IRepository<Product> _productRepository = productRepository;
    private readonly IRepository<ProductLink> _productLinkRepository = productLinkRepository;
    private readonly IProductPricingService _productPricingService = productPricingService;
    private readonly IMediaService _mediaService = mediaService;
    private readonly IRepository<CartRule> _cartRuleRepository = cartRuleRepository;
    private readonly IRepository<CartRuleUsage> _cartRuleUsageRepository = cartRuleUsageRepository;
    private readonly IRepository<Coupon> _couponRepository = couponRepository;

    public SmartTableResult<CartRuleListItem> GetGrid(SmartTableParam param)
    {
        var query = _cartRuleRepository.Query();
        var filter = param.ReadFilter<CartRuleGridFilter>();
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var term = filter.Search.Trim();
            var lower = term.ToLower();
            var byName = query.WhereContainsText(x => x.Name, term).Select(x => x.Id);
            query = query.Where(x => byName.Contains(x.Id) || x.Coupons.Any(c => c.Code.ToLower().Contains(lower)));
        }

        if (filter.Types.Count > 0)
        {
            var types = filter.Types.Select(x => (DiscountType)x).ToList();
            query = query.Where(x => types.Contains(x.DiscountType));
        }

        if (filter.Coupon.Count == 1)
        {
            var coupon = filter.Coupon[0] == "coupon";
            query = query.Where(x => x.IsCouponRequired == coupon);
        }

        if (filter.Status.Count == 1)
        {
            var active = filter.Status[0] == "active";
            query = query.Where(x => x.IsActive == active);
        }

        return query.ToSmartTableResult(param, x => new CartRuleListItem(
            x.Id,
            x.Name,
            x.DiscountType,
            x.UsePercentage,
            x.DiscountPercentage,
            x.DiscountAmount,
            x.BuyQuantity,
            x.GetQuantity,
            x.IsCouponRequired ? x.Coupons.Select(c => c.Code).FirstOrDefault() : null,
            x.StartOn,
            x.EndOn,
            x.IsActive,
            _cartRuleUsageRepository.Query().Where(u => u.CartRuleId == x.Id).Select(u => u.OrderId).Distinct().Count()));
    }

    public async Task<CartRuleForm> Get(long id)
    {
        var cartRule = await _cartRuleRepository.Query()
            .Include(x => x.Coupons)
            .Include(x => x.Products).ThenInclude(p => p.Product).ThenInclude(p => p.ThumbnailImage)
            .Include(x => x.Categories).ThenInclude(c => c.Category)
            .Include(x => x.Brands).ThenInclude(b => b.Brand)
            .Include(x => x.GetProducts).ThenInclude(p => p.Product).ThenInclude(p => p.ThumbnailImage)
            .Include(x => x.GetCategories).ThenInclude(c => c.Category)
            .Include(x => x.CustomerGroups)
            .AsSplitQuery()
            .FirstOrDefaultAsync(x => x.Id == id);
        if (cartRule == null)
        {
            return null;
        }

        return new CartRuleForm
        {
            Id = cartRule.Id,
            Name = cartRule.Name,
            Description = cartRule.Description,
            IsActive = cartRule.IsActive,
            StartOn = cartRule.StartOn,
            EndOn = cartRule.EndOn,
            DiscountType = cartRule.DiscountType,
            UsePercentage = cartRule.UsePercentage,
            DiscountPercentage = cartRule.DiscountPercentage,
            DiscountAmount = cartRule.DiscountAmount,
            MaxDiscountAmount = cartRule.MaxDiscountAmount,
            MaxDiscountedQuantity = cartRule.MaxDiscountedQuantity,
            AppliedToSubCategories = cartRule.AppliedToSubCategories,
            IsCumulative = cartRule.IsCumulative,
            DiscountLimitation = cartRule.DiscountLimitation,
            LimitationTimes = cartRule.LimitationTimes,
            MinOrderSubTotal = cartRule.MinOrderSubTotal,
            IsCouponRequired = cartRule.IsCouponRequired,
            CouponCode = cartRule.IsCouponRequired ? cartRule.Coupons.FirstOrDefault()?.Code : null,
            BuyQuantity = Math.Max(cartRule.BuyQuantity, 1),
            GetQuantity = Math.Max(cartRule.GetQuantity, 1),
            MaxUsesPerOrder = cartRule.MaxUsesPerOrder,
            GetsSameProducts = cartRule.GetsSameProducts,
            Products = ToProducts(cartRule.Products.Select(x => x.Product)),
            Categories = ToItems(cartRule.Categories.Select(x => x.Category)),
            GetProducts = ToProducts(cartRule.GetProducts.Select(x => x.Product)),
            GetCategories = ToItems(cartRule.GetCategories.Select(x => x.Category)),
            Brands = [.. cartRule.Brands.OrderBy(x => x.Brand.Name).Select(x => new CartRuleItemVm { Id = x.BrandId, Name = x.Brand.Name, IsPublished = x.Brand.IsPublished })],
            CustomerGroupIds = [.. cartRule.CustomerGroups.Select(x => x.CustomerGroupId)],
            UsageCount = await _cartRuleUsageRepository.Query().Where(u => u.CartRuleId == id).Select(u => u.OrderId).Distinct().CountAsync()
        };
    }

    public async Task<Result<long>> Create(CartRuleForm model)
    {
        if (await Validate(model, null) is { } error)
        {
            return Result.Fail<long>(error);
        }

        var cartRule = new CartRule();
        Apply(model, cartRule);
        _cartRuleRepository.Add(cartRule);
        await _cartRuleRepository.SaveChangesAsync();
        return Result.Ok(cartRule.Id);
    }

    public async Task<Result> Update(long id, CartRuleForm model)
    {
        var cartRule = await _cartRuleRepository.Query()
            .Include(x => x.Coupons)
            .Include(x => x.Products)
            .Include(x => x.Categories)
            .Include(x => x.Brands)
            .Include(x => x.GetProducts)
            .Include(x => x.GetCategories)
            .Include(x => x.CustomerGroups)
            .AsSplitQuery()
            .FirstOrDefaultAsync(x => x.Id == id);
        if (cartRule == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        if (await Validate(model, id) is { } error)
        {
            return Result.Fail(error);
        }

        Apply(model, cartRule);
        await _cartRuleRepository.SaveChangesAsync();
        return Result.Ok();
    }

    public async Task<Result> Delete(long id)
    {
        var cartRule = await _cartRuleRepository.Query().FirstOrDefaultAsync(x => x.Id == id);
        if (cartRule == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        if (await _cartRuleUsageRepository.Query().AnyAsync(x => x.CartRuleId == id))
        {
            return Result.Fail($"The discount “{cartRule.Name}” cannot be deleted because orders have used it. Turn it off instead.");
        }

        _cartRuleRepository.Remove(cartRule);
        await _cartRuleRepository.SaveChangesAsync();
        return Result.Ok();
    }

    public SmartTableResult<CartRuleUsageListItem> GetUsageGrid(SmartTableParam param)
    {
        var query = _cartRuleUsageRepository.Query();

        var search = param.ReadFilter<CartRuleUsageGridSearch>();
        if (!string.IsNullOrWhiteSpace(search.RuleName))
        {
            query = query.WhereContainsText(x => x.CartRule.Name, search.RuleName);
        }

        if (!string.IsNullOrWhiteSpace(search.CouponCode))
        {
            query = query.WhereContainsText(x => x.Coupon.Code, search.CouponCode);
        }

        if (!string.IsNullOrWhiteSpace(search.FullName))
        {
            query = query.WhereContainsText(x => x.User.FullName, search.FullName);
        }

        if (search.CreatedOn?.Before is { } before)
        {
            query = query.Where(x => x.CreatedOn <= before);
        }

        if (search.CreatedOn?.After is { } after)
        {
            query = query.Where(x => x.CreatedOn >= after);
        }

        return query.ToSmartTableResult(param,
            x => new CartRuleUsageListItem(x.Id, x.CartRuleId, x.CartRule.Name, x.UserId, x.User.FullName, x.Coupon.Code, x.OrderId, x.CreatedOn));
    }

    /// <summary>Null when the form is valid, else the message for the admin.</summary>
    private async Task<string> Validate(CartRuleForm model, long? id)
    {
        if (model.UsePercentage && (model.DiscountPercentage <= 0 || model.DiscountPercentage > 100))
        {
            return "The percentage must be more than 0 and at most 100.";
        }

        if (!model.UsePercentage && model.DiscountAmount <= 0)
        {
            return "The discount amount must be more than 0.";
        }

        if (model.MaxDiscountAmount is <= 0 || model.MaxDiscountedQuantity is <= 0 || model.MinOrderSubTotal is < 0)
        {
            return "The maximum discount, maximum discounted quantity and minimum order value must be greater than 0 (or left empty).";
        }

        if (model.DiscountLimitation != DiscountLimitation.Unlimited && model.LimitationTimes <= 0)
        {
            return "Enter how many times it can be used (more than 0).";
        }

        if (model.StartOn.HasValue && model.EndOn.HasValue && model.EndOn <= model.StartOn)
        {
            return "The end date must be after the start date.";
        }

        var noTargets = model.DiscountType switch
        {
            DiscountType.AssignedToProducts => model.Products.Count == 0,
            DiscountType.AssignedToCategories => model.Categories.Count == 0,
            DiscountType.AssignedToBrands => model.Brands.Count == 0,
            DiscountType.BuyXGetY => model.Products.Count + model.Categories.Count == 0,
            _ => false
        };
        if (noTargets)
        {
            return model.DiscountType switch
            {
                DiscountType.AssignedToProducts => "Pick at least one discounted product.",
                DiscountType.AssignedToCategories => "Pick at least one discounted category.",
                DiscountType.BuyXGetY => "Choose the products or categories to buy.",
                _ => "Pick at least one discounted brand."
            };
        }

        if (model.DiscountType == DiscountType.BuyXGetY)
        {
            if (model.BuyQuantity <= 0 || model.GetQuantity <= 0 || model.MaxUsesPerOrder is <= 0)
            {
                return "The quantity to buy, the quantity given and the number of uses must be above 0.";
            }

            if (!model.GetsSameProducts && model.GetProducts.Count + model.GetCategories.Count == 0)
            {
                return "Choose the products or categories given.";
            }
        }

        if (model.IsCouponRequired)
        {
            var code = model.CouponCode?.Trim();
            if (string.IsNullOrEmpty(code))
            {
                return "Enter the coupon code.";
            }

            var lower = code.ToLower();
            if (await _couponRepository.Query().AnyAsync(x => x.Code.ToLower() == lower && x.CartRuleId != (id ?? 0)))
            {
                return $"The coupon code “{code}” is already used by another discount.";
            }
        }

        return null;
    }

    private static void Apply(CartRuleForm model, CartRule cartRule)
    {
        cartRule.Name = model.Name.Trim();
        cartRule.Description = HtmlContent.SanitizeOrNull(model.Description);
        cartRule.IsActive = model.IsActive;
        cartRule.StartOn = model.StartOn;
        cartRule.EndOn = model.EndOn;
        cartRule.DiscountType = model.DiscountType;
        cartRule.UsePercentage = model.UsePercentage;
        cartRule.DiscountPercentage = model.UsePercentage ? model.DiscountPercentage : 0;
        cartRule.DiscountAmount = model.UsePercentage ? 0 : model.DiscountAmount;
        cartRule.MaxDiscountAmount = model.UsePercentage ? model.MaxDiscountAmount : null;
        cartRule.MaxDiscountedQuantity = cartRule.IsProductLevel ? model.MaxDiscountedQuantity : null;
        cartRule.AppliedToSubCategories = model.DiscountType is DiscountType.AssignedToCategories or DiscountType.BuyXGetY && model.AppliedToSubCategories;
        // "Buy X get Y" discounts never overlap, so there is nothing to choose between.
        var buyXGetY = model.DiscountType == DiscountType.BuyXGetY;
        cartRule.IsCumulative = !buyXGetY && model.IsCumulative;
        cartRule.BuyQuantity = buyXGetY ? model.BuyQuantity : 0;
        cartRule.GetQuantity = buyXGetY ? model.GetQuantity : 0;
        cartRule.MaxUsesPerOrder = buyXGetY ? model.MaxUsesPerOrder : null;
        cartRule.GetsSameProducts = buyXGetY && model.GetsSameProducts;
        cartRule.DiscountLimitation = model.DiscountLimitation;
        cartRule.LimitationTimes = model.DiscountLimitation == DiscountLimitation.Unlimited ? 0 : model.LimitationTimes;
        cartRule.MinOrderSubTotal = model.MinOrderSubTotal;
        cartRule.IsCouponRequired = model.IsCouponRequired;

        // One coupon code per discount; the usages keep pointing at the coupon row when its code changes.
        var code = model.IsCouponRequired ? model.CouponCode?.Trim() : null;
        var coupon = cartRule.Coupons.FirstOrDefault();
        if (!string.IsNullOrEmpty(code))
        {
            if (coupon == null)
            {
                cartRule.Coupons.Add(new Coupon { CartRule = cartRule, Code = code });
            }
            else
            {
                coupon.Code = code;
            }
        }

        // Targets of the other types are dropped so a changed type leaves no hidden restriction.
        Sync(cartRule.Products, model.DiscountType == DiscountType.AssignedToProducts || buyXGetY ? model.Products.Select(x => x.Id) : [],
            x => x.ProductId, id => new CartRuleProduct { CartRule = cartRule, ProductId = id });
        Sync(cartRule.Categories, model.DiscountType == DiscountType.AssignedToCategories || buyXGetY ? model.Categories.Select(x => x.Id) : [],
            x => x.CategoryId, id => new CartRuleCategory { CartRule = cartRule, CategoryId = id });
        Sync(cartRule.Brands, model.DiscountType == DiscountType.AssignedToBrands ? model.Brands.Select(x => x.Id) : [],
            x => x.BrandId, id => new CartRuleBrand { CartRule = cartRule, BrandId = id });
        var givesOthers = buyXGetY && !model.GetsSameProducts;
        Sync(cartRule.GetProducts, givesOthers ? model.GetProducts.Select(x => x.Id) : [],
            x => x.ProductId, id => new CartRuleGetProduct { CartRule = cartRule, ProductId = id });
        Sync(cartRule.GetCategories, givesOthers ? model.GetCategories.Select(x => x.Id) : [],
            x => x.CategoryId, id => new CartRuleGetCategory { CartRule = cartRule, CategoryId = id });
        Sync(cartRule.CustomerGroups, model.CustomerGroupIds,
            x => x.CustomerGroupId, id => new CartRuleCustomerGroup { CartRule = cartRule, CustomerGroupId = id });
    }

    private List<CartRuleProductVm> ToProducts(IEnumerable<Product> products) => [.. products.OrderBy(x => x.Name).Select(x => new CartRuleProductVm
    {
        Id = x.Id,
        Name = x.Name,
        IsPublished = x.IsPublished,
        Sku = x.Sku,
        Price = x.Price,
        ThumbnailImageUrl = _mediaService.GetThumbnailUrl(x.ThumbnailImage)
    })];

    private static List<CartRuleItemVm> ToItems(IEnumerable<Category> categories) =>
        [.. categories.Select(x => new CartRuleItemVm { Id = x.Id, Name = x.Name, IsPublished = x.IsPublished })];

    private static void Sync<T>(IList<T> current, IEnumerable<long> wanted, Func<T, long> key, Func<long, T> create)
    {
        var ids = wanted.ToHashSet();
        foreach (var removed in current.Where(x => !ids.Contains(key(x))).ToList())
        {
            current.Remove(removed);
        }

        foreach (var id in ids.Where(id => current.All(x => key(x) != id)))
        {
            current.Add(create(id));
        }
    }

    public async Task<IList<CartRuleProductPrice>> GetProductPrices(IReadOnlyCollection<long> productIds)
    {
        var prices = await new SellingPrices(_productRepository, _productLinkRepository, _productPricingService).Load([.. productIds.Distinct().Take(500)]);
        return [.. prices.Values.Select(x => new CartRuleProductPrice(x.Id, x.MinPrice, x.MaxPrice, x.VariantCount, x.OnSale))];
    }
}
