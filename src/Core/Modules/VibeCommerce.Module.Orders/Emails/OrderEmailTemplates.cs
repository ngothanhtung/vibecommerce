using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Localization;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Templates;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Orders.Templates;

namespace VibeCommerce.Module.Orders.Emails;

public class OrderPlacedEmailTemplate(ITemplateRenderer renderer, IStringLocalizerFactory localizerFactory) : EmailTemplate<OrderPlacedData>
{
    private readonly ITemplateRenderer _renderer = renderer;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);

    public override string Type => EmailTypes.OrderPlaced;

    protected override async Task<EmailContent> Render(EmailJob job, OrderPlacedData data, CancellationToken cancellationToken) =>
        new(_localizer["Order #{0}", data.OrderId],
            await _renderer.RenderAsync<OrderEmailToCustomer>(new Dictionary<string, object> { [nameof(OrderEmailToCustomer.Order)] = data }));
}

public class PaymentSucceededEmailTemplate(EmailWriter writer, IStringLocalizerFactory localizerFactory) : EmailTemplate<OrderNoticeData>
{
    private readonly EmailWriter _writer = writer;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);

    public override string Type => EmailTypes.PaymentSucceeded;

    protected override Task<EmailContent> Render(EmailJob job, OrderNoticeData data, CancellationToken cancellationToken) =>
        _writer.Notice(_localizer["We received your payment for order #{0}", data.OrderId], data.CustomerName,
            [_localizer["Thank you. Your payment arrived and we are preparing your order."]],
            [(_localizer["Order No."], $"#{data.OrderId}"), (_localizer["Amount"], data.Currency.Format(data.Amount))]);
}

public class OrderCanceledEmailTemplate(EmailWriter writer, IStringLocalizerFactory localizerFactory) : EmailTemplate<OrderNoticeData>
{
    private readonly EmailWriter _writer = writer;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);

    public override string Type => EmailTypes.OrderCanceled;

    protected override Task<EmailContent> Render(EmailJob job, OrderNoticeData data, CancellationToken cancellationToken) =>
        _writer.Notice(_localizer["Order #{0} was canceled", data.OrderId], data.CustomerName,
            [_localizer["Your order was canceled and will not be delivered. If you already paid, the store will contact you about a refund."]],
            [(_localizer["Order No."], $"#{data.OrderId}"), (_localizer["Order Total"], data.Currency.Format(data.Amount))]);
}

public class RefundSucceededEmailTemplate(EmailWriter writer, IStringLocalizerFactory localizerFactory) : EmailTemplate<OrderNoticeData>
{
    private readonly EmailWriter _writer = writer;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);

    public override string Type => EmailTypes.RefundSucceeded;

    protected override Task<EmailContent> Render(EmailJob job, OrderNoticeData data, CancellationToken cancellationToken) =>
        _writer.Notice(_localizer["Refund for order #{0}", data.OrderId], data.CustomerName,
            [_localizer["We refunded part or all of your order. Depending on your bank, the money may take a few days to arrive."]],
            [(_localizer["Order No."], $"#{data.OrderId}"), (_localizer["Amount refunded"], data.Currency.Format(data.Amount))]);
}

public class ShipmentDispatchedEmailTemplate(EmailWriter writer, IStringLocalizerFactory localizerFactory) : EmailTemplate<ShipmentDispatchedData>
{
    private readonly EmailWriter _writer = writer;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);

    public override string Type => EmailTypes.ShipmentDispatched;

    protected override Task<EmailContent> Render(EmailJob job, ShipmentDispatchedData data, CancellationToken cancellationToken)
    {
        // Carriers and staff type this address: only a web address becomes a button.
        var link = System.Uri.TryCreate(data.TrackingUrl, System.UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http" ? data.TrackingUrl : null;
        return _writer.Notice(_localizer["Order #{0} is on its way", data.OrderId], data.CustomerName,
            [_localizer["Your parcel was picked up and is on its way to you."]],
            [
                (_localizer["Order No."], $"#{data.OrderId}"),
                (_localizer["Carrier"], data.Carrier),
                (_localizer["Tracking number"], data.TrackingNumber),
                (_localizer["Expected delivery"], data.ExpectedOn?.ToStoreTime().ToString("dd/MM/yyyy"))
            ],
            link, _localizer["Track your parcel"]);
    }
}
