using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Localization;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.Emails;
using VibeCommerce.Module.Orders.Models;

namespace VibeCommerce.Module.Orders.Services;

public class ReturnRequestService(
    IRepository<ReturnRequest> returnRequestRepository,
    IRepository<ReturnRequestReason> reasonRepository,
    IRepository<ReturnRequestAction> actionRepository,
    IRepository<Order> orderRepository,
    IContentLocalizationService contentLocalization,
    IConfiguration configuration,
    IStringLocalizerFactory localizerFactory,
    IEmailQueue emailQueue,
    IAffiliateCommissionService affiliateCommissions,
    IStaffNotifier notifier) : IReturnRequestService
{
    /// <summary>Requests in these statuses no longer hold units of the order line.</summary>
    private static readonly ReturnRequestStatus[] ClosedStatuses = [ReturnRequestStatus.RequestRejected, ReturnRequestStatus.Cancelled];

    private readonly IRepository<ReturnRequest> _returnRequestRepository = returnRequestRepository;
    private readonly IRepository<ReturnRequestReason> _reasonRepository = reasonRepository;
    private readonly IRepository<ReturnRequestAction> _actionRepository = actionRepository;
    private readonly IRepository<Order> _orderRepository = orderRepository;
    private readonly IContentLocalizationService _contentLocalization = contentLocalization;
    private readonly IConfiguration _configuration = configuration;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);
    private readonly IEmailQueue _emailQueue = emailQueue;
    private readonly IAffiliateCommissionService _affiliateCommissions = affiliateCommissions;
    private readonly IStaffNotifier _notifier = notifier;

    /// <summary>UI-string key (English) of a status; vi-VN.json translates it.</summary>
    public static string StatusKey(ReturnRequestStatus status) => status switch
    {
        ReturnRequestStatus.Pending => "Pending",
        ReturnRequestStatus.Received => "Received",
        ReturnRequestStatus.ReturnAuthorized => "Return authorized",
        ReturnRequestStatus.ItemsRepaired => "Items repaired",
        ReturnRequestStatus.ItemsRefunded => "Items refunded",
        ReturnRequestStatus.RequestRejected => "Request rejected",
        ReturnRequestStatus.Cancelled => "Cancelled",
        _ => status.ToString()
    };

    /// <summary>The mask with {ID}, {YYYY}, {YY}, {MM}, {DD} (store-local creation date) replaced.</summary>
    public static string FormatNumber(string mask, long id, DateTimeOffset createdOn)
    {
        if (string.IsNullOrWhiteSpace(mask))
        {
            return id.ToString();
        }

        var date = createdOn.ToStoreTime();
        var number = mask
            .Replace("{ID}", id.ToString(), StringComparison.OrdinalIgnoreCase)
            .Replace("{YYYY}", date.ToString("yyyy"), StringComparison.OrdinalIgnoreCase)
            .Replace("{YY}", date.ToString("yy"), StringComparison.OrdinalIgnoreCase)
            .Replace("{MM}", date.ToString("MM"), StringComparison.OrdinalIgnoreCase)
            .Replace("{DD}", date.ToString("dd"), StringComparison.OrdinalIgnoreCase);
        // A mask without {ID} would give every request the same number.
        return mask.Contains("{ID}", StringComparison.OrdinalIgnoreCase) ? number : $"{number}{id}";
    }

    public ReturnRequestSettings GetSettings() => new(
        _configuration.GetValue("Orders.ReturnRequestsEnabled", true),
        Math.Max(_configuration.GetValue("Orders.ReturnRequestDays", 30), 0),
        _configuration["Orders.ReturnRequestNumberMask"],
        _configuration["Orders.ReturnRequestNotifyEmail"]?.Trim());

    public async Task<Result<ReturnableOrder>> GetReturnableOrder(long orderId, long customerId)
    {
        var settings = GetSettings();
        if (!settings.Enabled)
        {
            return Result.Fail<ReturnableOrder>(ReturnRequestErrors.Disabled);
        }

        var order = await _orderRepository.Query()
            .Include(x => x.OrderItems).ThenInclude(x => x.Product).ThenInclude(x => x.ThumbnailImage)
            .Include(x => x.OrderItems).ThenInclude(x => x.Product).ThenInclude(x => x.OptionCombinations).ThenInclude(x => x.Option)
            .FirstOrDefaultAsync(x => x.Id == orderId && x.CustomerId == customerId && x.ParentId == null);
        if (order == null)
        {
            return Result.Fail<ReturnableOrder>(ResultErrors.NotFound);
        }

        if (!IsEligible(order, settings))
        {
            return Result.Fail<ReturnableOrder>(ReturnRequestErrors.NotAllowed);
        }

        var requested = await RequestedQuantities(order.Id);
        var items = order.OrderItems
            .OrderBy(x => x.Id)
            .Select(x => new ReturnableItem(x, requested.GetValueOrDefault(x.Id)))
            .ToList();
        return Result.Ok(new ReturnableOrder(order, items, await GetReasons(), await GetActions()));
    }

    public async Task<bool> CanRequestReturn(long orderId, long customerId)
    {
        var settings = GetSettings();
        if (!settings.Enabled)
        {
            return false;
        }

        var order = await _orderRepository.Query()
            .Where(x => x.Id == orderId && x.CustomerId == customerId && x.ParentId == null)
            .Select(x => new { x.OrderStatus, x.CreatedOn, Quantity = x.OrderItems.Sum(i => i.Quantity) })
            .FirstOrDefaultAsync();
        if (order == null || !IsEligible(order.OrderStatus, order.CreatedOn, settings))
        {
            return false;
        }

        var requested = (await RequestedQuantities(orderId)).Values.Sum();
        return requested < order.Quantity;
    }

    public async Task<Result<IList<ReturnRequest>>> Submit(long customerId, ReturnRequestSubmission submission)
    {
        var returnable = await GetReturnableOrder(submission.OrderId, customerId);
        if (!returnable.Success)
        {
            return Result.Fail<IList<ReturnRequest>>(returnable.Error);
        }

        var (order, items, reasons, actions) = returnable.Value;
        var lines = submission.Items.Where(x => x.Quantity > 0).GroupBy(x => x.OrderItemId).Select(g => (OrderItemId: g.Key, Quantity: g.Sum(x => x.Quantity))).ToList();
        if (lines.Count == 0)
        {
            return Result.Fail<IList<ReturnRequest>>(ReturnRequestErrors.NoItems);
        }

        foreach (var line in lines)
        {
            var item = items.FirstOrDefault(x => x.Item.Id == line.OrderItemId);
            if (item == null || line.Quantity > item.AvailableQuantity)
            {
                return Result.Fail<IList<ReturnRequest>>(ReturnRequestErrors.InvalidQuantity);
            }
        }

        // The lists are optional for the store: a list without entries is not asked.
        var reason = reasons.FirstOrDefault(x => x.Id == submission.ReasonId);
        if (reasons.Count > 0 && reason == null)
        {
            return Result.Fail<IList<ReturnRequest>>(ReturnRequestErrors.InvalidReason);
        }

        var action = actions.FirstOrDefault(x => x.Id == submission.ActionId);
        if (actions.Count > 0 && action == null)
        {
            return Result.Fail<IList<ReturnRequest>>(ReturnRequestErrors.InvalidAction);
        }

        var comments = string.IsNullOrWhiteSpace(submission.Comments) ? null : submission.Comments.Trim();
        if (comments?.Length > 2000)
        {
            comments = comments[..2000];
        }

        var now = DateTimeOffset.UtcNow;
        var requests = lines.Select(line => new ReturnRequest
        {
            OrderId = order.Id,
            OrderItemId = line.OrderItemId,
            OrderItem = order.OrderItems.First(x => x.Id == line.OrderItemId),
            CustomerId = customerId,
            Quantity = line.Quantity,
            ReasonForReturn = reason?.Name,
            RequestedAction = action?.Name,
            CustomerComments = comments,
            Status = ReturnRequestStatus.Pending,
            CreatedOn = now,
            LatestUpdatedOn = now
        }).ToList();

        using (var transaction = _returnRequestRepository.BeginTransaction())
        {
            foreach (var request in requests)
            {
                _returnRequestRepository.Add(request);
            }

            await _returnRequestRepository.SaveChangesAsync();
            var mask = GetSettings().NumberMask;
            foreach (var request in requests)
            {
                request.CustomNumber = FormatNumber(mask, request.Id, request.CreatedOn);
            }

            await _returnRequestRepository.SaveChangesAsync();
            foreach (var request in requests)
            {
                await _notifier.Notify(StaffNotificationKinds.ReturnRequest, request.Id,
                    new { Number = request.CustomNumber, request.OrderId, Product = request.OrderItem.Product?.Name, request.Quantity });
            }

            await _emailQueue.CommitWith(transaction, EmailTypes.ReturnRequest, () => NotifyCreated(order, requests));
        }

        // Returned items no longer earn the affiliate a commission.
        await _affiliateCommissions.SyncOrder(order.Id);
        return Result.Ok<IList<ReturnRequest>>(requests);
    }

    public async Task<IList<ReturnRequest>> GetCustomerRequests(long customerId) =>
        await _returnRequestRepository.Query()
            .Include(x => x.OrderItem).ThenInclude(x => x.Product).ThenInclude(x => x.ThumbnailImage)
            .Include(x => x.OrderItem).ThenInclude(x => x.Product).ThenInclude(x => x.OptionCombinations).ThenInclude(x => x.Option)
            .Where(x => x.CustomerId == customerId)
            .OrderByDescending(x => x.CreatedOn).ThenByDescending(x => x.Id)
            .ToListAsync();

    public async Task<IList<ReturnRequestOption>> GetReasons()
    {
        var reasons = await _reasonRepository.Query().OrderBy(x => x.DisplayOrder).ThenBy(x => x.Name).ToListAsync();
        return [.. reasons.Select(x => new ReturnRequestOption(x.Id, _contentLocalization.GetLocalizedProperty(x, nameof(x.Name), x.Name)))];
    }

    public async Task<IList<ReturnRequestOption>> GetActions()
    {
        var actions = await _actionRepository.Query().OrderBy(x => x.DisplayOrder).ThenBy(x => x.Name).ToListAsync();
        return [.. actions.Select(x => new ReturnRequestOption(x.Id, _contentLocalization.GetLocalizedProperty(x, nameof(x.Name), x.Name)))];
    }

    public string Describe(string error) => error switch
    {
        ResultErrors.NotFound => _localizer["Order not found."],
        ReturnRequestErrors.Disabled => _localizer["Returns are not available in this store."],
        ReturnRequestErrors.NotAllowed => _localizer["This order can no longer be returned."],
        ReturnRequestErrors.NoItems => _localizer["Choose the quantity of at least one product to return."],
        ReturnRequestErrors.InvalidQuantity => _localizer["The quantity to return is more than you can return."],
        ReturnRequestErrors.InvalidReason => _localizer["Choose a reason for the return."],
        ReturnRequestErrors.InvalidAction => _localizer["Choose what you would like us to do."],
        _ => error
    };

    public Task NotifyStatusChanged(ReturnRequest request) =>
        SendEmail($"return-request:{request.Id}:{Guid.NewGuid():N}:customer", request.Customer?.Email, request.CustomerId,
            EmailData(ReturnRequestEmailKind.StatusChanged, request.OrderId, request.Customer, [request]));

    private async Task NotifyCreated(Order order, IList<ReturnRequest> requests)
    {
        var customer = await _orderRepository.Query().Where(x => x.Id == order.Id).Select(x => x.Customer).FirstOrDefaultAsync();
        // One email for the lines asked back together, known by the first of them.
        await SendEmail($"return-request:{requests[0].Id}:created:store", GetSettings().NotifyEmail, null,
            EmailData(ReturnRequestEmailKind.ForStore, order.Id, customer, requests));
        await SendEmail($"return-request:{requests[0].Id}:created:customer", customer?.Email, customer?.Id,
            EmailData(ReturnRequestEmailKind.Received, order.Id, customer, requests));
    }

    private Task SendEmail(string key, string to, long? userId, ReturnRequestEmailData data) => _emailQueue.Send(new EmailRequest
    {
        Key = key,
        Type = EmailTypes.ReturnRequest,
        RecipientEmail = to,
        RecipientUserId = userId,
        BusinessType = "order",
        BusinessId = data.OrderId,
        Data = data
    });

    private static ReturnRequestEmailData EmailData(ReturnRequestEmailKind kind, long orderId, User customer, IList<ReturnRequest> requests) => new()
    {
        Kind = kind,
        OrderId = orderId,
        Customer = string.IsNullOrWhiteSpace(customer?.FullName) ? EmailPrivacy.Mask(customer?.Email) : customer.FullName,
        Reason = requests[0].ReasonForReturn,
        Action = requests[0].RequestedAction,
        Comments = requests[0].CustomerComments,
        Lines = [.. requests.Select(x => new ReturnRequestEmailLine(x.CustomNumber, x.OrderItem?.Product?.Name, x.Quantity, StatusKey(x.Status)))]
    };

    private static bool IsEligible(Order order, ReturnRequestSettings settings) => IsEligible(order.OrderStatus, order.CreatedOn, settings);

    private static bool IsEligible(OrderStatus status, DateTimeOffset createdOn, ReturnRequestSettings settings) =>
        ReturnRequestSettings.ReturnableStatuses.Contains(status)
        && (settings.Days == 0 || createdOn.AddDays(settings.Days) >= DateTimeOffset.UtcNow);

    /// <summary>Units of each order line already asked back by open (not rejected or cancelled) requests.</summary>
    private async Task<Dictionary<long, int>> RequestedQuantities(long orderId) =>
        await _returnRequestRepository.Query()
            .Where(x => x.OrderId == orderId && !ClosedStatuses.Contains(x.Status))
            .GroupBy(x => x.OrderItemId)
            .Select(g => new { g.Key, Quantity = g.Sum(x => x.Quantity) })
            .ToDictionaryAsync(x => x.Key, x => x.Quantity);
}
