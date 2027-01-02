using System;
using System.Globalization;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.PaymentMomo.Models;
using VibeCommerce.Module.PaymentMomo.ViewModels;
using VibeCommerce.Module.Payments.Models;

namespace VibeCommerce.Module.Payments.BackOffice.Services.Refunds;

/// <summary>
/// MoMo refunds (payment gateway v2: POST /v2/gateway/api/refund). The payment holds MoMo's transId; the refund needs an order id
/// of its own, which MoMo accepts once, so the same refund cannot run twice. Only codes known to be refusals count as failed:
/// anything else stays pending and is settled by hand from MoMo Business.
/// </summary>
public class MomoRefundGateway(IPaymentProviderAdminService providers, IHttpClientFactory httpClientFactory) : IRefundGateway
{
    private readonly IPaymentProviderAdminService _providers = providers;
    private readonly IHttpClientFactory _httpClientFactory = httpClientFactory;

    public string PaymentMethod => "MomoPayment";

    public async Task<bool> IsConfigured() => await Settings() is { PartnerCode.Length: > 0, AccessKey.Length: > 0, SecretKey.Length: > 0 };

    /// <summary>MoMo only knows whole đồng: it charged the payment rounded like this.</summary>
    public Task<RefundQuote> Quote(Payment payment, decimal alreadyRefunded, decimal amount, CancellationToken cancellationToken)
    {
        var units = RefundMath.Share(decimal.ToInt64(decimal.Round(payment.Amount)), payment.Amount, alreadyRefunded, amount);
        return Task.FromResult(!long.TryParse(payment.GatewayTransactionId, NumberStyles.None, CultureInfo.InvariantCulture, out _)
            ? new RefundQuote(null, null, "Khoản thanh toán này không có mã giao dịch MoMo hợp lệ.")
            : units <= 0
                ? new RefundQuote(null, null, "Số tiền quá nhỏ so với đơn vị tiền tệ của cổng thanh toán.")
                : new RefundQuote(RefundMath.Format(units, 0), "VND"));
    }

    public async Task<RefundAnswer> Send(Payment payment, PaymentRefund refund, CancellationToken cancellationToken)
    {
        var settings = await Settings();
        var requestId = refund.GatewayKey;
        var description = $"Refund order #{refund.OrderId}";
        var body = new JsonObject
        {
            ["partnerCode"] = settings.PartnerCode,
            ["orderId"] = refund.GatewayKey,
            ["requestId"] = requestId,
            ["amount"] = long.Parse(refund.GatewayAmount, CultureInfo.InvariantCulture),
            ["transId"] = long.Parse(payment.GatewayTransactionId, CultureInfo.InvariantCulture),
            ["lang"] = "vi",
            ["description"] = description,
            ["signature"] = Sign(settings, refund.GatewayAmount, description, refund.GatewayKey, requestId, payment.GatewayTransactionId)
        };

        using var message = new HttpRequestMessage(HttpMethod.Post, (settings.IsSandbox ? "https://test-payment.momo.vn" : "https://payment.momo.vn") + "/v2/gateway/api/refund")
        {
            Content = new StringContent(body.ToJsonString(), Encoding.UTF8, "application/json")
        };
        var response = await GatewayResponse.Send(_httpClientFactory.CreateClient(), message, cancellationToken);
        var code = response.Body["resultCode"].Text();
        var text = code == null ? null : $"{code} - {response.Body["message"].Text()}";
        return code switch
        {
            "0" => new RefundAnswer(RefundOutcome.Succeeded, response.Body["transId"].Text()),
            // Access denied, bad request or signature, wrong amount, unknown transaction, refused or not refundable.
            "11" or "12" or "13" or "20" or "21" or "22" or "42" or "1080" or "1081" or "1088" => new RefundAnswer(RefundOutcome.Failed, null, text),
            _ => new RefundAnswer(RefundOutcome.Pending, null, text)
        };
    }

    public Task<RefundAnswer> Check(Payment payment, PaymentRefund refund, CancellationToken cancellationToken) =>
        Task.FromResult(new RefundAnswer(RefundOutcome.Pending, refund.GatewayRefundId, "Xem giao dịch trên MoMo Business rồi xác nhận kết quả tại đây."));

    /// <summary>HMAC-SHA256 (hex) of the fields in alphabetical order, with the secret key.</summary>
    public static string Sign(MomoPaymentConfigForm settings, string amount, string description, string orderId, string requestId, string transId)
    {
        var raw = $"accessKey={settings.AccessKey}&amount={amount}&description={description}&orderId={orderId}&partnerCode={settings.PartnerCode}&requestId={requestId}&transId={transId}";
        return Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(settings.SecretKey), Encoding.UTF8.GetBytes(raw)));
    }

    private Task<MomoPaymentConfigForm> Settings() => _providers.GetSettings<MomoPaymentConfigForm>(PaymentProviderHelper.MomoPaymentProviderId);
}
