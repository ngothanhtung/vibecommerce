using System;
using System.Collections.Generic;
using System.Linq;
using System.Linq.Expressions;
using System.Security.Cryptography;
using System.Threading.Tasks;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>Webhooks: which software is told about which events, and what was sent to it.</summary>
public interface IWebhookAdminService
{
    /// <summary>Names of the events a webhook can ask for.</summary>
    IReadOnlyList<string> GetEvents();

    Task<IList<WebhookItem>> GetList();

    Task<WebhookItem> Get(long id);

    Task<Result<WebhookSecret>> Create(WebhookForm model);

    Task<Result> Update(long id, WebhookForm model);

    /// <summary>Also deletes the record of what was sent.</summary>
    Task<Result> Delete(long id);

    /// <summary>A new signing secret; the old one is not used any more.</summary>
    Task<Result<WebhookSecret>> RenewSecret(long id);

    /// <summary>Sends a "ping" event now, also when the webhook is off.</summary>
    Task<Result<WebhookDeliveryItem>> Test(long id);

    SmartTableResult<WebhookDeliveryItem> GetDeliveries(long id, SmartTableParam param);

    Task<WebhookDeliveryDetail> GetDelivery(long id, long deliveryId);

    /// <summary>Sends a delivery again now, whatever became of it.</summary>
    Task<Result<WebhookDeliveryItem>> Resend(long id, long deliveryId);
}

public class WebhookAdminService(VibeDbContext dbContext, IWebhookSender sender) : IWebhookAdminService
{
    public const string BadUrl = "The receiving address must be a full http(s) address.";
    public const string NoEvents = "Pick at least one event.";
    public const string UnknownEvent = "This event does not exist.";

    private static readonly Expression<Func<WebhookDelivery, WebhookDeliveryItem>> ToItem = x => new WebhookDeliveryItem(x.Id, x.EventId, x.Event, x.Status, x.Attempts,
        x.CreatedOn, x.LastAttemptOn, x.Status == WebhookDeliveryStatus.Pending ? x.NextAttemptOn : null, x.ResponseStatus, x.Error);

    private readonly VibeDbContext _dbContext = dbContext;
    private readonly IWebhookSender _sender = sender;

    public IReadOnlyList<string> GetEvents() => WebhookEvents.All;

    public async Task<IList<WebhookItem>> GetList() => await Items(_dbContext.Set<Webhook>()).ToListAsync();

    public Task<WebhookItem> Get(long id) => Items(_dbContext.Set<Webhook>().Where(x => x.Id == id)).FirstOrDefaultAsync();

    public async Task<Result<WebhookSecret>> Create(WebhookForm model)
    {
        if (Check(model) is { } error)
        {
            return Result.Fail<WebhookSecret>(error);
        }

        var webhook = new Webhook { Secret = NewSecret() };
        Fill(webhook, model);
        _dbContext.Add(webhook);
        await _dbContext.SaveChangesAsync();
        return Result.Ok(new WebhookSecret(webhook.Id, webhook.Secret));
    }

    public async Task<Result> Update(long id, WebhookForm model)
    {
        var webhook = await _dbContext.Set<Webhook>().FirstOrDefaultAsync(x => x.Id == id);
        if (webhook == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        if (Check(model) is { } error)
        {
            return Result.Fail(error);
        }

        Fill(webhook, model);
        await _dbContext.SaveChangesAsync();
        return Result.Ok();
    }

    public async Task<Result> Delete(long id) =>
        await _dbContext.Set<Webhook>().Where(x => x.Id == id).ExecuteDeleteAsync() == 1 ? Result.Ok() : Result.Fail(ResultErrors.NotFound);

    public async Task<Result<WebhookSecret>> RenewSecret(long id)
    {
        var webhook = await _dbContext.Set<Webhook>().FirstOrDefaultAsync(x => x.Id == id);
        if (webhook == null)
        {
            return Result.Fail<WebhookSecret>(ResultErrors.NotFound);
        }

        webhook.Secret = NewSecret();
        await _dbContext.SaveChangesAsync();
        return Result.Ok(new WebhookSecret(webhook.Id, webhook.Secret));
    }

    public async Task<Result<WebhookDeliveryItem>> Test(long id)
    {
        if (!await _dbContext.Set<Webhook>().AnyAsync(x => x.Id == id))
        {
            return Result.Fail<WebhookDeliveryItem>(ResultErrors.NotFound);
        }

        var delivery = WebhookPublisher.Deliveries(WebhookEvents.Ping, new { Message = "VibeCommerce" }, [id]).Single();
        _dbContext.Add(delivery);
        await _dbContext.SaveChangesAsync();
        return await SendNow(delivery.Id);
    }

    public SmartTableResult<WebhookDeliveryItem> GetDeliveries(long id, SmartTableParam param)
    {
        var filter = param.ReadFilter<WebhookDeliveryFilter>();
        var query = _dbContext.Set<WebhookDelivery>().AsNoTracking().Where(x => x.WebhookId == id);
        if (filter.Status is { Count: > 0 })
        {
            var statuses = filter.Status.Select(x => (WebhookDeliveryStatus)x).ToList();
            query = query.Where(x => statuses.Contains(x.Status));
        }

        if (filter.Event is { Count: > 0 })
        {
            query = query.Where(x => filter.Event.Contains(x.Event));
        }

        return query.ToSmartTableResult(param, ToItem);
    }

    public async Task<WebhookDeliveryDetail> GetDelivery(long id, long deliveryId)
    {
        var query = _dbContext.Set<WebhookDelivery>().AsNoTracking().Where(x => x.Id == deliveryId && x.WebhookId == id);
        return await query.Select(ToItem).FirstOrDefaultAsync() is { } item
            ? new WebhookDeliveryDetail(item, await query.Select(x => x.Payload).FirstAsync())
            : null;
    }

    public async Task<Result<WebhookDeliveryItem>> Resend(long id, long deliveryId)
    {
        var now = DateTimeOffset.UtcNow;
        var updated = await _dbContext.Set<WebhookDelivery>().Where(x => x.Id == deliveryId && x.WebhookId == id)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Status, WebhookDeliveryStatus.Pending).SetProperty(x => x.NextAttemptOn, now));
        return updated == 1 ? await SendNow(deliveryId) : Result.Fail<WebhookDeliveryItem>(ResultErrors.NotFound);
    }

    private async Task<Result<WebhookDeliveryItem>> SendNow(long deliveryId)
    {
        // Null = the background job took it a moment earlier; the list shows what became of it.
        await _sender.Send(deliveryId);
        return Result.Ok(await _dbContext.Set<WebhookDelivery>().AsNoTracking().Where(x => x.Id == deliveryId).Select(ToItem).FirstAsync());
    }

    private IQueryable<WebhookItem> Items(IQueryable<Webhook> webhooks)
    {
        var deliveries = _dbContext.Set<WebhookDelivery>();
        return webhooks.AsNoTracking().OrderBy(x => x.Name).Select(x => new WebhookItem(x.Id, x.Name, x.Url, x.Events, x.IsActive, x.CreatedOn,
            deliveries.Where(d => d.WebhookId == x.Id).OrderByDescending(d => d.Id).Select(d => (WebhookDeliveryStatus?)d.Status).FirstOrDefault(),
            deliveries.Where(d => d.WebhookId == x.Id).Max(d => (DateTimeOffset?)d.CreatedOn),
            deliveries.Count(d => d.WebhookId == x.Id && d.Status == WebhookDeliveryStatus.Failed && d.Event != WebhookEvents.Ping)));
    }

    private static string Check(WebhookForm model)
    {
        if (!Uri.TryCreate(model.Url?.Trim(), UriKind.Absolute, out var url) || url.Scheme is not ("http" or "https") || url.UserInfo.Length > 0)
        {
            return BadUrl;
        }

        return model.Events.Count == 0 ? NoEvents : model.Events.Any(x => !WebhookEvents.All.Contains(x)) ? UnknownEvent : null;
    }

    private static void Fill(Webhook webhook, WebhookForm model)
    {
        webhook.Name = model.Name.Trim();
        webhook.Url = model.Url.Trim();
        webhook.Events = [.. WebhookEvents.All.Where(model.Events.Contains)];
        webhook.IsActive = model.IsActive;
    }

    private static string NewSecret() => "whsec_" + WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
}
