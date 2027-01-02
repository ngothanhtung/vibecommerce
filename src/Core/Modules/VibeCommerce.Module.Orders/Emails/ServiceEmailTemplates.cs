using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Localization;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Templates;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Orders.Templates;
using VibeCommerce.Module.Pricing.Models;

namespace VibeCommerce.Module.Orders.Emails;

public class GiftCardEmailTemplate(ITemplateRenderer renderer, IRepository<GiftCard> cardRepository, IStringLocalizerFactory localizerFactory, IConfiguration configuration)
    : EmailTemplate<GiftCardEmailData>
{
    private readonly ITemplateRenderer _renderer = renderer;
    private readonly IRepository<GiftCard> _cardRepository = cardRepository;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);
    private readonly IConfiguration _configuration = configuration;

    public override string Type => EmailTypes.GiftCard;

    protected override async Task<EmailContent> Render(EmailJob job, GiftCardEmailData data, CancellationToken cancellationToken)
    {
        var card = await _cardRepository.Query().FirstOrDefaultAsync(x => x.Id == data.GiftCardId, cancellationToken);
        if (card is not { IsActivated: true } || string.IsNullOrEmpty(card.Code))
        {
            return EmailContent.Skip("gift-card-inactive");
        }

        // The address was corrected: the code must not go to the old one.
        if (!string.Equals(card.RecipientEmail?.Trim(), job.RecipientEmail, StringComparison.OrdinalIgnoreCase))
        {
            return EmailContent.Skip("address-changed");
        }

        var html = await _renderer.RenderAsync<GiftCardEmail>(new Dictionary<string, object>
        {
            [nameof(GiftCardEmail.Card)] = card,
            [nameof(GiftCardEmail.AmountText)] = data.Currency.Format(card.RemainingAmount),
            [nameof(GiftCardEmail.StoreUrl)] = SiteAddress.Shop(_configuration)
        });
        return new EmailContent(string.IsNullOrEmpty(card.SenderName) ? _localizer["You received a gift card"] : _localizer["{0} sent you a gift card", card.SenderName], html);
    }
}

public class ReturnRequestEmailTemplate(ITemplateRenderer renderer, IStringLocalizerFactory localizerFactory) : EmailTemplate<ReturnRequestEmailData>
{
    private readonly ITemplateRenderer _renderer = renderer;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);

    public override string Type => EmailTypes.ReturnRequest;

    protected override async Task<EmailContent> Render(EmailJob job, ReturnRequestEmailData data, CancellationToken cancellationToken)
    {
        var numbers = string.Join(", ", data.Lines.Select(x => "#" + x.Number));
        var (subject, intro) = data.Kind switch
        {
            ReturnRequestEmailKind.ForStore => (_localizer["New return request {0} (order #{1})", numbers, data.OrderId],
                _localizer["{0} asked to return items of order #{1}.", data.Customer, data.OrderId]),
            ReturnRequestEmailKind.StatusChanged => (_localizer["Return request #{0}: {1}", data.Lines[0].Number, _localizer[data.Lines[0].Status]],
                _localizer["The status of your return request has changed."]),
            _ => (_localizer["We received your return request {0}", numbers],
                _localizer["We received your return request for order #{0}. We will let you know when its status changes.", data.OrderId])
        };
        return new EmailContent(subject, await _renderer.RenderAsync<ReturnRequestEmail>(new Dictionary<string, object>
        {
            [nameof(ReturnRequestEmail.Title)] = subject.Value,
            [nameof(ReturnRequestEmail.Intro)] = intro.Value,
            [nameof(ReturnRequestEmail.Data)] = data
        }));
    }
}

/// <summary>The five emails to affiliates: one template each, told apart by <paramref name="type"/>.</summary>
public class AffiliateEmailTemplate(string type, EmailWriter writer, IStringLocalizerFactory localizerFactory, IConfiguration configuration) : EmailTemplate<AffiliateEmailData>
{
    public static readonly IReadOnlyList<string> Types =
        [EmailTypes.AffiliateApproved, EmailTypes.AffiliateRejected, EmailTypes.AffiliatePayoutPaid, EmailTypes.AffiliatePayoutRejected, EmailTypes.AffiliateTierUpgraded];

    private readonly EmailWriter _writer = writer;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);
    private readonly IConfiguration _configuration = configuration;

    public override string Type { get; } = type;

    protected override Task<EmailContent> Render(EmailJob job, AffiliateEmailData data, CancellationToken cancellationToken)
    {
        var page = SiteAddress.Shop(_configuration) is { } site ? site + "/user/affiliate" : null;
        var reason = string.IsNullOrWhiteSpace(data.Note) ? null : _localizer["Reason: {0}", data.Note].Value;
        return Type switch
        {
            EmailTypes.AffiliateApproved => _writer.Notice(_localizer["Your affiliate application was approved"], data.Name,
                [_localizer["Welcome to our affiliate program. Share your link: you earn a commission on the orders of the customers you bring."]],
                null, page, _localizer["Get your affiliate link"]),
            EmailTypes.AffiliateRejected => _writer.Notice(_localizer["Your affiliate application"], data.Name,
                [_localizer["We are sorry, we cannot accept your affiliate application at the moment."], reason],
                null, page, _localizer["Open the affiliate page"]),
            EmailTypes.AffiliatePayoutPaid => _writer.Notice(_localizer["Payout #{0} was paid", data.PayoutId], data.Name,
                [_localizer["We transferred your affiliate commissions."], data.Note],
                [
                    (_localizer["Amount"], data.Currency.Format(data.Amount)),
                    (_localizer["Bank account"], data.BankAccount),
                    (_localizer["Transaction reference"], data.TransactionReference)
                ],
                page, _localizer["See your commissions"]),
            EmailTypes.AffiliatePayoutRejected => _writer.Notice(_localizer["Payout #{0} was declined", data.PayoutId], data.Name,
                [_localizer["Your payout request was declined. The commissions are available again."], reason],
                [(_localizer["Amount"], data.Currency.Format(data.Amount))], page, _localizer["See your commissions"]),
            _ => _writer.Notice(_localizer["You reached the {0} tier", data.TierName], data.Name,
                [_localizer["Congratulations! Your sales moved you up to the {0} tier.", data.TierName], data.Note],
                [(_localizer["Commission"], $"{data.TierRate:0.##}%")], page, _localizer["Open the affiliate page"])
        };
    }
}
