using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Payments.Models;
using VibeCommerce.Module.PaymentStripe.Models;
using VibeCommerce.Module.PaymentStripe.ViewModels;

namespace VibeCommerce.Module.Payments.BackOffice.Services.Refunds;

/// <summary>
/// Stripe refunds (POST /v1/refunds with an Idempotency-Key). The payment holds the charge id (ch_…), or the PaymentIntent's
/// (pi_…) when Stripe gave no charge. The refund's key is also stored in its metadata, so a lost answer can be looked up.
/// </summary>
public class StripeRefundGateway(IPaymentProviderAdminService providers, IHttpClientFactory httpClientFactory) : IRefundGateway
{
    private const string Api = "https://api.stripe.com/v1";
    private const string KeyMetadata = "vibe_refund";

    // https://docs.stripe.com/currencies#zero-decimal
    private static readonly HashSet<string> ZeroDecimal =
        ["BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA", "PYG", "RWF", "VND", "VUV", "XAF", "XOF", "XPF"];

    private readonly IPaymentProviderAdminService _providers = providers;
    private readonly IHttpClientFactory _httpClientFactory = httpClientFactory;

    public string PaymentMethod => "Stripe";

    public async Task<bool> IsConfigured() => !string.IsNullOrWhiteSpace((await Settings())?.PrivateKey);

    public async Task<RefundQuote> Quote(Payment payment, decimal alreadyRefunded, decimal amount, CancellationToken cancellationToken)
    {
        var id = payment.GatewayTransactionId;
        var response = await Call(HttpMethod.Get, IsIntent(id) ? $"/payment_intents/{Uri.EscapeDataString(id)}" : $"/charges/{Uri.EscapeDataString(id)}", null, null, cancellationToken);
        if (!response.IsSuccess)
        {
            return new RefundQuote(null, null, Error(response) ?? "Stripe không trả lời, chưa hoàn khoản nào. Hãy thử lại.");
        }

        var currency = response.Body["currency"].Text()?.ToUpperInvariant();
        var charged = Number(response.Body[IsIntent(id) ? "amount_received" : "amount_captured"] ?? response.Body["amount"]);
        var units = RefundMath.Share(charged, payment.Amount, alreadyRefunded, amount);
        return units <= 0
            ? new RefundQuote(null, null, "Số tiền quá nhỏ so với đơn vị tiền tệ của cổng thanh toán.")
            : new RefundQuote(RefundMath.Format(units, Decimals(currency)), currency);
    }

    public async Task<RefundAnswer> Send(Payment payment, PaymentRefund refund, CancellationToken cancellationToken)
    {
        var decimals = Decimals(refund.GatewayCurrency);
        var units = (long)(decimal.Parse(refund.GatewayAmount, CultureInfo.InvariantCulture) * (decimals == 0 ? 1 : 100));
        var response = await Call(HttpMethod.Post, "/refunds", new Dictionary<string, string>
        {
            [IsIntent(payment.GatewayTransactionId) ? "payment_intent" : "charge"] = payment.GatewayTransactionId,
            ["amount"] = units.ToString(CultureInfo.InvariantCulture),
            ["metadata[order]"] = refund.OrderId.ToString(CultureInfo.InvariantCulture),
            [$"metadata[{KeyMetadata}]"] = refund.GatewayKey
        }, refund.GatewayKey, cancellationToken);

        return response.IsSuccess ? Answer(response.Body)
            : response.IsRefusal ? new RefundAnswer(RefundOutcome.Failed, null, Error(response))
            : new RefundAnswer(RefundOutcome.Pending, null, Error(response));
    }

    public async Task<RefundAnswer> Check(Payment payment, PaymentRefund refund, CancellationToken cancellationToken)
    {
        if (!string.IsNullOrEmpty(refund.GatewayRefundId))
        {
            var single = await Call(HttpMethod.Get, $"/refunds/{Uri.EscapeDataString(refund.GatewayRefundId)}", null, null, cancellationToken);
            return single.IsSuccess ? Answer(single.Body) : new RefundAnswer(RefundOutcome.Pending, refund.GatewayRefundId, Error(single));
        }

        var id = payment.GatewayTransactionId;
        var list = await Call(HttpMethod.Get, $"/refunds?limit=100&{(IsIntent(id) ? "payment_intent" : "charge")}={Uri.EscapeDataString(id)}", null, null, cancellationToken);
        if (!list.IsSuccess)
        {
            return new RefundAnswer(RefundOutcome.Pending, null, Error(list));
        }

        var found = (list.Body["data"] as JsonArray)?.OfType<JsonObject>().FirstOrDefault(x => x["metadata"]?[KeyMetadata].Text() == refund.GatewayKey);
        return found == null ? new RefundAnswer(RefundOutcome.NotFound) : Answer(found);
    }

    /// <summary>Refund status: succeeded, pending, requires_action, failed, canceled.</summary>
    private static RefundAnswer Answer(JsonObject refund) => refund["status"].Text() switch
    {
        "succeeded" => new RefundAnswer(RefundOutcome.Succeeded, refund["id"].Text()),
        "failed" or "canceled" => new RefundAnswer(RefundOutcome.Failed, refund["id"].Text(), refund["failure_reason"].Text() ?? refund["status"].Text()),
        _ => new RefundAnswer(RefundOutcome.Pending, refund["id"].Text())
    };

    private async Task<GatewayResponse> Call(HttpMethod method, string path, Dictionary<string, string> form, string idempotencyKey, CancellationToken cancellationToken)
    {
        using var message = new HttpRequestMessage(method, Api + path);
        message.Headers.Authorization = new AuthenticationHeaderValue("Bearer", (await Settings()).PrivateKey.Trim());
        if (form != null)
        {
            message.Content = new FormUrlEncodedContent(form);
        }

        if (idempotencyKey != null)
        {
            message.Headers.Add("Idempotency-Key", idempotencyKey);
        }

        return await GatewayResponse.Send(_httpClientFactory.CreateClient(), message, cancellationToken);
    }

    private Task<StripeConfigForm> Settings() => _providers.GetSettings<StripeConfigForm>(PaymentProviderHelper.StripeProviderId);

    private static bool IsIntent(string id) => id.StartsWith("pi_", StringComparison.Ordinal);

    private static int Decimals(string currency) => ZeroDecimal.Contains(currency ?? "") ? 0 : 2;

    private static long Number(JsonNode node) => long.TryParse(node.Text(), NumberStyles.None, CultureInfo.InvariantCulture, out var value) ? value : 0;

    private static string Error(GatewayResponse response) => response.Body["error"]?["message"].Text();
}
