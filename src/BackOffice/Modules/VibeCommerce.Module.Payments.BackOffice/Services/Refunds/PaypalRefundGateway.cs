using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.PaymentPaypalExpress.Models;
using VibeCommerce.Module.PaymentPaypalExpress.ViewModels;
using VibeCommerce.Module.Payments.Models;

namespace VibeCommerce.Module.Payments.BackOffice.Services.Refunds;

/// <summary>
/// PayPal refunds (Payments API v2: POST /v2/payments/captures/{id}/refund with a PayPal-Request-Id). The payment holds the
/// capture id. The amount is a share of the captured one, so a changed exchange rate setting does not matter. The refund's
/// key is its custom_id, which the PayPal order lists, so a lost answer can be looked up.
/// </summary>
public class PaypalRefundGateway(IPaymentProviderAdminService providers, IHttpClientFactory httpClientFactory) : IRefundGateway
{
    private static readonly HashSet<string> ZeroDecimal = ["HUF", "JPY", "TWD"];

    private readonly IPaymentProviderAdminService _providers = providers;
    private readonly IHttpClientFactory _httpClientFactory = httpClientFactory;
    private string _accessToken;

    public string PaymentMethod => "PaypalExpress";

    public async Task<bool> IsConfigured() => await Settings() is { ClientId.Length: > 0, ClientSecret.Length: > 0 };

    public async Task<RefundQuote> Quote(Payment payment, decimal alreadyRefunded, decimal amount, CancellationToken cancellationToken)
    {
        var capture = await Call(HttpMethod.Get, CapturePath(payment), null, null, cancellationToken);
        var currency = capture.Body["amount"]?["currency_code"].Text()?.ToUpperInvariant();
        if (!capture.IsSuccess || !decimal.TryParse(capture.Body["amount"]?["value"].Text(), NumberStyles.Number, CultureInfo.InvariantCulture, out var captured))
        {
            return new RefundQuote(null, null, Error(capture) ?? "PayPal không trả lời, chưa hoàn khoản nào. Hãy thử lại.");
        }

        var decimals = ZeroDecimal.Contains(currency ?? "") ? 0 : 2;
        var units = RefundMath.Share((long)(captured * (decimals == 0 ? 1 : 100)), payment.Amount, alreadyRefunded, amount);
        return units <= 0
            ? new RefundQuote(null, null, "Số tiền quá nhỏ so với đơn vị tiền tệ của cổng thanh toán.")
            : new RefundQuote(RefundMath.Format(units, decimals), currency);
    }

    public async Task<RefundAnswer> Send(Payment payment, PaymentRefund refund, CancellationToken cancellationToken)
    {
        // Signing in moves no money: a failure here is a clear "not refunded".
        if (await AccessToken(cancellationToken) == null)
        {
            return new RefundAnswer(RefundOutcome.Failed, null, "PayPal từ chối Client ID / Client secret hoặc không trả lời.");
        }

        var response = await Call(HttpMethod.Post, CapturePath(payment) + "/refund", new JsonObject
        {
            ["amount"] = new JsonObject { ["currency_code"] = refund.GatewayCurrency, ["value"] = refund.GatewayAmount },
            ["custom_id"] = refund.GatewayKey
        }, refund.GatewayKey, cancellationToken);

        return response.IsSuccess ? Answer(response.Body)
            : response.IsRefusal ? new RefundAnswer(RefundOutcome.Failed, null, Error(response))
            : new RefundAnswer(RefundOutcome.Pending, null, Error(response));
    }

    public async Task<RefundAnswer> Check(Payment payment, PaymentRefund refund, CancellationToken cancellationToken)
    {
        if (!string.IsNullOrEmpty(refund.GatewayRefundId))
        {
            var single = await Call(HttpMethod.Get, $"/v2/payments/refunds/{Uri.EscapeDataString(refund.GatewayRefundId)}", null, null, cancellationToken);
            return single.IsSuccess ? Answer(single.Body) : new RefundAnswer(RefundOutcome.Pending, refund.GatewayRefundId, Error(single));
        }

        var capture = await Call(HttpMethod.Get, CapturePath(payment), null, null, cancellationToken);
        var orderId = capture.Body["supplementary_data"]?["related_ids"]?["order_id"].Text();
        if (!capture.IsSuccess || string.IsNullOrEmpty(orderId))
        {
            return new RefundAnswer(RefundOutcome.Pending, null, Error(capture));
        }

        var order = await Call(HttpMethod.Get, $"/v2/checkout/orders/{Uri.EscapeDataString(orderId)}", null, null, cancellationToken);
        if (!order.IsSuccess || order.Body["purchase_units"] is not JsonArray units)
        {
            return new RefundAnswer(RefundOutcome.Pending, null, Error(order));
        }

        var found = units.SelectMany(unit => (unit?["payments"]?["refunds"] as JsonArray ?? []).OfType<JsonObject>())
            .FirstOrDefault(x => x["custom_id"].Text() == refund.GatewayKey);
        return found == null ? new RefundAnswer(RefundOutcome.NotFound) : Answer(found);
    }

    /// <summary>Refund status: COMPLETED, PENDING, FAILED, CANCELLED.</summary>
    private static RefundAnswer Answer(JsonObject refund) => refund["status"].Text() switch
    {
        "COMPLETED" => new RefundAnswer(RefundOutcome.Succeeded, refund["id"].Text()),
        "FAILED" or "CANCELLED" => new RefundAnswer(RefundOutcome.Failed, refund["id"].Text(), refund["status_details"]?["reason"].Text() ?? refund["status"].Text()),
        _ => new RefundAnswer(RefundOutcome.Pending, refund["id"].Text(), refund["status_details"]?["reason"].Text())
    };

    private async Task<GatewayResponse> Call(HttpMethod method, string path, JsonObject body, string requestId, CancellationToken cancellationToken)
    {
        var token = await AccessToken(cancellationToken);
        if (token == null)
        {
            return new GatewayResponse(0, []);
        }

        using var message = new HttpRequestMessage(method, ApiBase(await Settings()) + path);
        message.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body != null)
        {
            message.Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json");
            message.Headers.Add("Prefer", "return=representation");
        }

        if (requestId != null)
        {
            message.Headers.Add("PayPal-Request-Id", requestId);
        }

        return await GatewayResponse.Send(_httpClientFactory.CreateClient(), message, cancellationToken);
    }

    private async Task<string> AccessToken(CancellationToken cancellationToken)
    {
        if (_accessToken != null)
        {
            return _accessToken;
        }

        var settings = await Settings();
        using var message = new HttpRequestMessage(HttpMethod.Post, ApiBase(settings) + "/v1/oauth2/token")
        {
            Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["grant_type"] = "client_credentials" })
        };
        message.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.ASCII.GetBytes($"{settings.ClientId}:{settings.ClientSecret}")));
        var response = await GatewayResponse.Send(_httpClientFactory.CreateClient(), message, cancellationToken);
        return _accessToken = response.IsSuccess ? response.Body["access_token"].Text() : null;
    }

    private Task<PaypalExpressConfigForm> Settings() => _providers.GetSettings<PaypalExpressConfigForm>(PaymentProviderHelper.PaypalExpressProviderId);

    private static string ApiBase(PaypalExpressConfigForm settings) => $"https://api-m{settings.EnvironmentUrlPart}.paypal.com";

    private static string CapturePath(Payment payment) => $"/v2/payments/captures/{Uri.EscapeDataString(payment.GatewayTransactionId)}";

    private static string Error(GatewayResponse response) =>
        response.Body["details"]?[0]?["description"].Text() ?? response.Body["message"].Text();
}
