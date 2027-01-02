using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.FrontStoreApi.Controllers;
using VibeCommerce.Module.Core.FrontStoreApi.ViewModels;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Pricing.Services;

namespace VibeCommerce.Module.Orders.FrontStoreApi.Controllers;

/// <summary>The signed-in shopper's orders.</summary>
[Authorize]
[Route(Prefix + "/orders")]
public class OrdersApiController(IRepository<Order> orderRepository, IWorkContext workContext, ICurrencyService currencyService, IMediaService mediaService, IReturnRequestService returnRequestService, IRewardPointsService rewardPointsService,
    IGiftCardService giftCardService, IContentLocalizationService contentLocalization) : StoreApiControllerBase
{
    private readonly IContentLocalizationService _contentLocalization = contentLocalization;
    private readonly IReturnRequestService _returnRequestService = returnRequestService;
    private readonly IRewardPointsService _rewardPointsService = rewardPointsService;
    private readonly IGiftCardService _giftCardService = giftCardService;
    private readonly IRepository<Order> _orderRepository = orderRepository;
    private readonly IWorkContext _workContext = workContext;
    private readonly ICurrencyService _currencyService = currencyService;
    private readonly IMediaService _mediaService = mediaService;

    public class OrderSummaryDto
    {
        public long Id { get; set; }

        public DateTimeOffset CreatedOn { get; set; }

        /// <summary>OrderStatus name: New, PendingPayment, PaymentReceived, Shipping, Complete, Canceled…</summary>
        public string Status { get; set; }

        public decimal OrderTotal { get; set; }

        public string OrderTotalText { get; set; }

        public int ItemCount { get; set; }
    }

    public class OrderDetailTotalsDto
    {
        public decimal SubTotal { get; set; }

        public decimal DiscountAmount { get; set; }

        public decimal ShippingFeeAmount { get; set; }

        public decimal TaxAmount { get; set; }

        public decimal PaymentFeeAmount { get; set; }

        /// <summary>Value of the reward points used, already taken off OrderTotal.</summary>
        public decimal RedeemedRewardPointsAmount { get; set; }

        /// <summary>Paid with gift cards (after the points), already taken off OrderTotal.</summary>
        public decimal GiftCardAmount { get; set; }

        public decimal OrderTotal { get; set; }

        public string SubTotalText { get; set; }

        public string DiscountAmountText { get; set; }

        public string ShippingFeeAmountText { get; set; }

        public string TaxAmountText { get; set; }

        public string PaymentFeeAmountText { get; set; }

        public string RedeemedRewardPointsAmountText { get; set; }

        public string GiftCardAmountText { get; set; }

        public string OrderTotalText { get; set; }
    }

    public class OrderDetailViewedCurrencyDto
    {
        public string Code { get; set; }

        public decimal? Rate { get; set; }

        public string OrderTotalText { get; set; }
    }

    public class OrderDetailRewardPointsDto
    {
        public int RedeemedPoints { get; set; }

        /// <summary>Points earned once the order reached the store's awarded status (0 before).</summary>
        public int EarnedPoints { get; set; }

        /// <summary>Canceled or refunded: earned points taken back, spent points given back.</summary>
        public bool EarnedReversed { get; set; }

        public bool RedeemedReturned { get; set; }
    }

    public class OrderDetailGiftCardDto
    {
        public string Code { get; set; }

        public decimal Amount { get; set; }

        public string AmountText { get; set; }

        public bool Returned { get; set; }
    }

    public class OrderDetailShippingAddressDto
    {
        public string ContactName { get; set; }

        public string Phone { get; set; }

        public string AddressLine1 { get; set; }

        public string AddressLine2 { get; set; }

        public string City { get; set; }

        public string ZipCode { get; set; }

        public string DistrictName { get; set; }

        public string StateOrProvinceName { get; set; }

        public string CountryName { get; set; }
    }

    public class OrderDetailItemOptionDto
    {
        public string Name { get; set; }

        public string Value { get; set; }
    }

    public class OrderDetailItemDto
    {
        public long ProductId { get; set; }

        public string ProductName { get; set; }

        public string ImageUrl { get; set; }

        public IEnumerable<OrderDetailItemOptionDto> Options { get; set; }

        public int Quantity { get; set; }

        public decimal ProductPrice { get; set; }

        public string ProductPriceText { get; set; }

        public decimal LineTotal { get; set; }

        public string LineTotalText { get; set; }

        /// <summary>Gift card lines: who the cards are for.</summary>
        public string GiftCardRecipient { get; set; }
    }

    public class OrderDetailDto
    {
        public long Id { get; set; }

        public DateTimeOffset CreatedOn { get; set; }

        public string Status { get; set; }

        public string PaymentMethod { get; set; }

        public string ShippingMethod { get; set; }

        public string OrderNote { get; set; }

        public string CouponCode { get; set; }

        /// <summary>True: GET orders/{id}/return gives the return form.</summary>
        public bool CanRequestReturn { get; set; }

        public OrderDetailTotalsDto Totals { get; set; }

        /// <summary>The currency the shopper saw when ordering, if not the store's: the total at that day's rate.</summary>
        public OrderDetailViewedCurrencyDto ViewedCurrency { get; set; }

        public OrderDetailRewardPointsDto RewardPoints { get; set; }

        /// <summary>Gift cards that paid part of the order; returned = given back (order canceled or refunded).</summary>
        public IEnumerable<OrderDetailGiftCardDto> GiftCards { get; set; }

        public OrderDetailShippingAddressDto ShippingAddress { get; set; }

        public IEnumerable<OrderDetailItemDto> Items { get; set; }
    }

    /// <summary>Lists the orders of the shopper, newest first.</summary>
    [HttpGet]
    public async Task<PagedResult<OrderSummaryDto>> List([FromQuery] int page = 1, [FromQuery] int pageSize = 20)
    {
        var user = await _workContext.GetCurrentUser();
        pageSize = Math.Clamp(pageSize, 1, 100);
        var query = _orderRepository.Query().Where(x => x.CustomerId == user.Id && x.ParentId == null);
        var total = await query.CountAsync();
        page = Math.Min(Math.Max(page, 1), Math.Max((int)Math.Ceiling(total / (double)pageSize), 1));
        var orders = await query
            .OrderByDescending(x => x.CreatedOn).ThenByDescending(x => x.Id)
            .Skip((page - 1) * pageSize).Take(pageSize)
            .Select(x => new { x.Id, x.CreatedOn, x.OrderStatus, x.OrderTotal, ItemCount = x.OrderItems.Sum(i => i.Quantity) })
            .ToListAsync();
        return new PagedResult<OrderSummaryDto>
        {
            Total = total,
            Page = page,
            PageSize = pageSize,
            Items = [.. orders.Select(x => new OrderSummaryDto
            {
                Id = x.Id,
                CreatedOn = x.CreatedOn,
                Status = x.OrderStatus.ToString(),
                OrderTotal = x.OrderTotal,
                OrderTotalText = _currencyService.FormatCurrency(x.OrderTotal),
                ItemCount = x.ItemCount
            })]
        };
    }

    /// <summary>Gets an order of the shopper: totals, lines, address, points and gift cards.</summary>
    [HttpGet("{id:long}")]
    [ProducesResponseType<OrderDetailDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Get(long id)
    {
        var user = await _workContext.GetCurrentUser();
        var order = await _orderRepository.Query()
            .Include(x => x.ShippingAddress).ThenInclude(a => a.District)
            .Include(x => x.ShippingAddress).ThenInclude(a => a.StateOrProvince)
            .Include(x => x.ShippingAddress).ThenInclude(a => a.Country)
            .Include(x => x.OrderItems).ThenInclude(i => i.Product).ThenInclude(p => p.ThumbnailImage)
            .Include(x => x.OrderItems).ThenInclude(i => i.Product).ThenInclude(p => p.OptionCombinations).ThenInclude(o => o.Option)
            .FirstOrDefaultAsync(x => x.Id == id && x.CustomerId == user.Id);
        if (order == null)
        {
            return NotFound();
        }

        string Money(decimal value) => _currencyService.FormatCurrency(value);
        var address = order.ShippingAddress;
        var canRequestReturn = await _returnRequestService.CanRequestReturn(order.Id, user.Id);
        var points = await _rewardPointsService.ForOrder(order.Id);
        var giftCards = await _giftCardService.ForOrder(order.Id);
        return Ok(new OrderDetailDto
        {
            Id = order.Id,
            CreatedOn = order.CreatedOn,
            Status = order.OrderStatus.ToString(),
            PaymentMethod = order.PaymentMethod,
            ShippingMethod = order.ShippingMethod,
            OrderNote = order.OrderNote,
            CouponCode = order.CouponCode,
            CanRequestReturn = canRequestReturn,
            Totals = new OrderDetailTotalsDto
            {
                SubTotal = order.SubTotal,
                DiscountAmount = order.DiscountAmount,
                ShippingFeeAmount = order.ShippingFeeAmount,
                TaxAmount = order.TaxAmount,
                PaymentFeeAmount = order.PaymentFeeAmount,
                RedeemedRewardPointsAmount = order.RedeemedRewardPointsAmount,
                GiftCardAmount = order.GiftCardAmount,
                OrderTotal = order.OrderTotal,
                SubTotalText = Money(order.SubTotal),
                DiscountAmountText = Money(order.DiscountAmount),
                ShippingFeeAmountText = Money(order.ShippingFeeAmount),
                TaxAmountText = Money(order.TaxAmount),
                PaymentFeeAmountText = Money(order.PaymentFeeAmount),
                RedeemedRewardPointsAmountText = Money(order.RedeemedRewardPointsAmount),
                GiftCardAmountText = Money(order.GiftCardAmount),
                OrderTotalText = Money(order.OrderTotal)
            },
            ViewedCurrency = order.ViewedCurrencyCode == null ? null : new OrderDetailViewedCurrencyDto
            {
                Code = order.ViewedCurrencyCode,
                Rate = order.ViewedCurrencyRate,
                OrderTotalText = DisplayCurrency.FormatAt(order.ViewedCurrencyCode, order.ViewedCurrencyRate, order.OrderTotal)
            },
            RewardPoints = new OrderDetailRewardPointsDto
            {
                RedeemedPoints = order.RedeemedRewardPoints,
                EarnedPoints = points.Earned,
                EarnedReversed = points.EarnedReversed,
                RedeemedReturned = points.RedeemedReturned
            },
            GiftCards = giftCards.Select(x => new OrderDetailGiftCardDto { Code = x.Code, Amount = x.UsedAmount, AmountText = Money(x.UsedAmount), Returned = x.Returned }),
            ShippingAddress = address == null ? null : new OrderDetailShippingAddressDto
            {
                ContactName = address.ContactName,
                Phone = address.Phone,
                AddressLine1 = address.AddressLine1,
                AddressLine2 = address.AddressLine2,
                City = address.City,
                ZipCode = address.ZipCode,
                DistrictName = address.District?.Name,
                StateOrProvinceName = address.StateOrProvince?.Name,
                CountryName = address.Country?.Name
            },
            Items = order.OrderItems.Select(i => new OrderDetailItemDto
            {
                ProductId = i.ProductId,
                ProductName = _contentLocalization.GetLocalizedProperty(nameof(Product), i.ProductId, nameof(Product.Name), i.Product.Name),
                ImageUrl = AbsoluteUrl(_mediaService.GetThumbnailUrl(i.Product.ThumbnailImage)),
                Options = i.Product.OptionCombinations.OrderBy(o => o.SortIndex).Select(o => new OrderDetailItemOptionDto { Name = o.Option.Name, Value = o.Value }),
                Quantity = i.Quantity,
                ProductPrice = i.ProductPrice,
                ProductPriceText = Money(i.ProductPrice),
                LineTotal = i.Quantity * i.ProductPrice,
                LineTotalText = Money(i.Quantity * i.ProductPrice),
                GiftCardRecipient = GiftCardInfo.Parse(i.GiftCardInfo) is { } info ? info.RecipientName ?? info.RecipientEmail : null
            })
        });
    }
}
