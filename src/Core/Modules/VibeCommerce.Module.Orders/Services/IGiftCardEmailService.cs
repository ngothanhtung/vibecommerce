using System;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Orders.Emails;
using VibeCommerce.Module.Pricing.Models;

namespace VibeCommerce.Module.Orders.Services;

/// <summary>The gift card email to the recipient (code, value, message from the sender).</summary>
public interface IGiftCardEmailService
{
    /// <summary>Sends or queues the email and marks the card notified; false when it has no code/recipient email or sending failed (logged).</summary>
    Task<bool> NotifyRecipient(GiftCard card);
}

public class GiftCardEmailService(IEmailQueue queue, IRepository<GiftCard> giftCardRepository, IConfiguration configuration) : IGiftCardEmailService
{
    private readonly IEmailQueue _queue = queue;
    private readonly IRepository<GiftCard> _giftCardRepository = giftCardRepository;
    private readonly IConfiguration _configuration = configuration;

    public async Task<bool> NotifyRecipient(GiftCard card)
    {
        if (string.IsNullOrEmpty(card.Code) || string.IsNullOrEmpty(card.RecipientEmail))
        {
            return false;
        }

        using var transaction = _giftCardRepository.BeginTransaction();
        var sent = await _queue.Send(new EmailRequest
        {
            Key = $"gift-card:{card.Id}:{Guid.NewGuid():N}:recipient",
            Type = EmailTypes.GiftCard,
            RecipientEmail = card.RecipientEmail,
            BusinessType = "gift-card",
            BusinessId = card.Id,
            // Not the code: whoever reads the queue could spend the card.
            Data = new GiftCardEmailData(card.Id, EmailCurrency.Read(_configuration))
        });
        if (!sent.Success)
        {
            return false;
        }

        card.IsRecipientNotified = true;
        card.LatestUpdatedOn = DateTimeOffset.UtcNow;
        await _giftCardRepository.SaveChangesAsync();
        await transaction.CommitAsync();
        return true;
    }
}
