using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Orders.Emails;
using VibeCommerce.Module.Orders.Models;

namespace VibeCommerce.Module.Orders.Services;

/// <summary>Emails to affiliates, sent or queued. A mail server that fails never fails the caller.</summary>
public interface IAffiliateEmailService
{
    Task ApplicationApproved(Affiliate affiliate);

    Task ApplicationRejected(Affiliate affiliate);

    Task PayoutPaid(AffiliatePayout payout);

    Task PayoutRejected(AffiliatePayout payout);

    /// <summary>The affiliate moved up to <paramref name="tier"/>.</summary>
    Task TierUpgraded(long affiliateId, AffiliateTier tier);
}

public class AffiliateEmailService(IEmailQueue queue, IRepository<Affiliate> affiliateRepository, IConfiguration configuration) : IAffiliateEmailService
{
    private readonly IEmailQueue _queue = queue;
    private readonly IRepository<Affiliate> _affiliateRepository = affiliateRepository;
    private readonly IConfiguration _configuration = configuration;

    public Task ApplicationApproved(Affiliate affiliate) => Send(EmailTypes.AffiliateApproved, affiliate.Id, "approved", new AffiliateEmailData());

    public Task ApplicationRejected(Affiliate affiliate) =>
        Send(EmailTypes.AffiliateRejected, affiliate.Id, "rejected", new AffiliateEmailData { Note = affiliate.StatusReason });

    public Task PayoutPaid(AffiliatePayout payout) => Send(EmailTypes.AffiliatePayoutPaid, payout.AffiliateId, $"payout-{payout.Id}-paid", new AffiliateEmailData
    {
        PayoutId = payout.Id,
        Amount = payout.Amount,
        BankAccount = $"{payout.BankName} · {payout.AccountNumber}",
        TransactionReference = payout.TransactionReference,
        Note = payout.Note
    });

    public Task PayoutRejected(AffiliatePayout payout) => Send(EmailTypes.AffiliatePayoutRejected, payout.AffiliateId, $"payout-{payout.Id}-rejected",
        new AffiliateEmailData { PayoutId = payout.Id, Amount = payout.Amount, Note = payout.Note });

    public Task TierUpgraded(long affiliateId, AffiliateTier tier) => Send(EmailTypes.AffiliateTierUpgraded, affiliateId, $"tier-{tier.Id}",
        new AffiliateEmailData { TierName = tier.Name, TierRate = tier.Rate, Note = tier.Description });

    private async Task Send(string type, long affiliateId, string what, AffiliateEmailData data)
    {
        // The affiliate's own address and contact name, else its account's address.
        var contact = await _affiliateRepository.Query().Where(x => x.Id == affiliateId)
            .Select(x => new { x.UserId, x.Email, AccountEmail = x.User.Email, x.Address.ContactName })
            .FirstOrDefaultAsync();
        if (contact == null)
        {
            return;
        }

        await _queue.Send(new EmailRequest
        {
            Key = $"affiliate:{affiliateId}:{what}:{Guid.NewGuid():N}:affiliate",
            Type = type,
            RecipientEmail = contact.Email ?? contact.AccountEmail,
            RecipientUserId = contact.UserId,
            BusinessType = "affiliate",
            BusinessId = affiliateId,
            Data = data with { Name = contact.ContactName, Currency = EmailCurrency.Read(_configuration) }
        });
    }
}
