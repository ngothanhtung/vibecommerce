using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Payments.BackOffice.Services;
using VibeCommerce.Module.Payments.BackOffice.Services.Refunds;
using VibeCommerce.Module.Payments.BackOffice.ViewModels;
using VibeCommerce.Module.Payments.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.BackOffice;

/// <summary>What is sent to Stripe, PayPal and MoMo, and how their answers are read. No network: the calls are played back.</summary>
public class RefundGatewayTests
{
    private sealed class Settings(string json) : IPaymentProviderAdminService
    {
        private readonly string _json = json;

        public Task<T> GetSettings<T>(string providerId) where T : class, new() => Task.FromResult(VibeJson.Deserialize<T>(_json));
        public Task<IList<PaymentProviderListItem>> GetProviders() => throw new NotSupportedException();
        public Task<bool> SetEnabled(string providerId, bool isEnabled) => throw new NotSupportedException();
        public Task<bool> SaveSettings<T>(string providerId, T settings) => throw new NotSupportedException();
    }

    private sealed class Wire(Func<string, (int Status, string Body)> answer) : HttpMessageHandler, IHttpClientFactory
    {
        private readonly Func<string, (int Status, string Body)> _answer = answer;

        public List<(string Request, string Body, Dictionary<string, string> Headers)> Calls { get; } = [];

        public HttpClient CreateClient(string name) => new(this, disposeHandler: false);

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var line = $"{request.Method} {request.RequestUri}";
            Calls.Add((line, request.Content == null ? null : await request.Content.ReadAsStringAsync(cancellationToken), request.Headers.ToDictionary(x => x.Key, x => string.Join(",", x.Value))));
            var (status, body) = _answer(line);
            return status == 0 ? throw new HttpRequestException("no route") : new HttpResponseMessage((HttpStatusCode)status) { Content = new StringContent(body) };
        }
    }

    private static Payment Paid(decimal amount, string transaction) => new() { Amount = amount, GatewayTransactionId = transaction };

    private static PaymentRefund Refund(string amount, string currency, string gatewayId = null) =>
        new() { OrderId = 12, RequestKey = "key-1", GatewayAmount = amount, GatewayCurrency = currency, GatewayRefundId = gatewayId };

    private const string StripeKeys = """{ "PrivateKey": "sk_test" }""";
    private const string PaypalKeys = """{ "IsSandbox": true, "ClientId": "id", "ClientSecret": "secret", "CurrencyCode": "USD", "ExchangeRate": 1 }""";
    private const string MomoKeys = """{ "IsSandbox": true, "PartnerCode": "MOMO", "AccessKey": "ak", "SecretKey": "sk" }""";

    [Theory]
    [InlineData(1000, 3)]
    [InlineData(999, 7)]
    [InlineData(2599, 6)]
    public void Equal_parts_of_a_converted_payment_add_up_to_what_was_charged(long charged, int parts)
    {
        // 650,000 in the store's currency, charged as e.g. USD 25.99.
        const decimal Paid = 650_000;
        var part = decimal.Round(Paid / parts);
        long total = 0;
        decimal before = 0;
        for (var i = 1; i <= parts; i++)
        {
            var amount = i == parts ? Paid - before : part;
            total += RefundMath.Share(charged, Paid, before, amount);
            before += amount;
        }

        Assert.Equal(charged, total);
    }

    [Fact]
    public async Task Stripe_refunds_part_of_a_charge_in_cents_with_an_idempotency_key()
    {
        var wire = new Wire(x => x.StartsWith("GET") ? (200, """{ "amount": 4050, "amount_captured": 4050, "currency": "usd" }""") : (200, """{ "id": "re_1", "status": "succeeded" }"""));
        var gateway = new StripeRefundGateway(new Settings(StripeKeys), wire);

        var quote = await gateway.Quote(Paid(40.5m, "ch_1"), 0, 10.25m, default);
        Assert.Equal(("10.25", "USD", null), (quote.Amount, quote.Currency, quote.Problem));

        var answer = await gateway.Send(Paid(40.5m, "ch_1"), Refund("10.25", "USD"), default);
        Assert.Equal((RefundOutcome.Succeeded, "re_1"), (answer.Outcome, answer.RefundId));
        var (request, body, headers) = wire.Calls[^1];
        Assert.Equal("POST https://api.stripe.com/v1/refunds", request);
        Assert.Contains("charge=ch_1&amount=1025&", body);
        Assert.Equal("refund-12-key-1", headers["Idempotency-Key"]);
        Assert.Equal("Bearer sk_test", headers["Authorization"]);
    }

    [Fact]
    public async Task Stripe_amounts_in_dong_have_no_cents()
    {
        var wire = new Wire(x => x.StartsWith("GET") ? (200, """{ "amount_received": 150000, "currency": "vnd" }""") : (200, """{ "id": "re_1", "status": "pending" }"""));
        var gateway = new StripeRefundGateway(new Settings(StripeKeys), wire);

        var quote = await gateway.Quote(Paid(150_000, "pi_1"), 0, 50_000, default);
        Assert.Equal(("50000", "VND"), (quote.Amount, quote.Currency));
        Assert.Equal(RefundOutcome.Pending, (await gateway.Send(Paid(150_000, "pi_1"), Refund("50000", "VND"), default)).Outcome);
        Assert.Contains("payment_intent=pi_1&amount=50000&", wire.Calls[^1].Body);
    }

    [Theory]
    [InlineData(400, RefundOutcome.Failed)]
    [InlineData(402, RefundOutcome.Failed)]
    [InlineData(409, RefundOutcome.Pending)]
    [InlineData(429, RefundOutcome.Pending)]
    [InlineData(500, RefundOutcome.Pending)]
    [InlineData(0, RefundOutcome.Pending)]
    public async Task Only_a_clear_refusal_counts_as_not_refunded(int status, RefundOutcome expected)
    {
        var stripe = new StripeRefundGateway(new Settings(StripeKeys), new Wire(_ => (status, """{ "error": { "message": "no" } }""")));
        Assert.Equal(expected, (await stripe.Send(Paid(10, "ch_1"), Refund("10.00", "USD"), default)).Outcome);

        var paypal = new PaypalRefundGateway(new Settings(PaypalKeys), new Wire(x => x.EndsWith("/token") ? (200, """{ "access_token": "t" }""") : (status, """{ "message": "no" }""")));
        Assert.Equal(expected, (await paypal.Send(Paid(10, "CAP"), Refund("10.00", "USD"), default)).Outcome);
    }

    [Fact]
    public async Task Stripe_finds_a_refund_whose_answer_was_lost_by_its_key()
    {
        var found = new StripeRefundGateway(new Settings(StripeKeys), new Wire(_ => (200,
            """{ "data": [ { "id": "re_a", "status": "succeeded", "metadata": {} }, { "id": "re_b", "status": "succeeded", "metadata": { "vibe_refund": "refund-12-key-1" } } ] }""")));
        Assert.Equal("re_b", (await found.Check(Paid(10, "ch_1"), Refund("10.00", "USD"), default)).RefundId);

        var missing = new StripeRefundGateway(new Settings(StripeKeys), new Wire(_ => (200, """{ "data": [] }""")));
        Assert.Equal(RefundOutcome.NotFound, (await missing.Check(Paid(10, "ch_1"), Refund("10.00", "USD"), default)).Outcome);

        // Not being able to ask is not the same as "no such refund".
        var down = new StripeRefundGateway(new Settings(StripeKeys), new Wire(_ => (503, "")));
        Assert.Equal(RefundOutcome.Pending, (await down.Check(Paid(10, "ch_1"), Refund("10.00", "USD"), default)).Outcome);
    }

    [Fact]
    public async Task PayPal_gives_back_a_share_of_what_it_captured_whatever_the_exchange_rate_is_now()
    {
        var wire = new Wire(x => x.EndsWith("/token") ? (200, """{ "access_token": "t" }""")
            : x.StartsWith("GET") ? (200, """{ "amount": { "currency_code": "USD", "value": "25.99" } }""")
            : (201, """{ "id": "RF1", "status": "COMPLETED" }"""));
        var gateway = new PaypalRefundGateway(new Settings(PaypalKeys), wire);

        // The setting says 1 VND = 1 USD by now; the payment was captured at USD 25.99.
        var quote = await gateway.Quote(Paid(650_000, "CAP1"), 325_000, 325_000, default);
        Assert.Equal(("12.99", "USD"), (quote.Amount, quote.Currency));

        var answer = await gateway.Send(Paid(650_000, "CAP1"), Refund("12.99", "USD"), default);
        Assert.Equal((RefundOutcome.Succeeded, "RF1"), (answer.Outcome, answer.RefundId));
        var (request, body, headers) = wire.Calls[^1];
        Assert.Equal("POST https://api-m.sandbox.paypal.com/v2/payments/captures/CAP1/refund", request);
        Assert.Equal("""{"amount":{"currency_code":"USD","value":"12.99"},"custom_id":"refund-12-key-1"}""", body);
        Assert.Equal("refund-12-key-1", headers["PayPal-Request-Id"]);
    }

    [Fact]
    public async Task PayPal_finds_a_lost_refund_through_its_order()
    {
        var gateway = new PaypalRefundGateway(new Settings(PaypalKeys), new Wire(x => x.EndsWith("/token") ? (200, """{ "access_token": "t" }""")
            : x.Contains("/captures/") ? (200, """{ "supplementary_data": { "related_ids": { "order_id": "ORD" } } }""")
            : (200, """{ "purchase_units": [ { "payments": { "refunds": [ { "id": "RF2", "status": "COMPLETED", "custom_id": "refund-12-key-1" } ] } } ] }""")));
        Assert.Equal((RefundOutcome.Succeeded, "RF2"), await gateway.Check(Paid(10, "CAP"), Refund("10.00", "USD"), default) is var a ? (a.Outcome, a.RefundId) : default);
    }

    [Theory]
    [InlineData("0", RefundOutcome.Succeeded)]
    [InlineData("1081", RefundOutcome.Failed)]
    [InlineData("13", RefundOutcome.Failed)]
    [InlineData("7000", RefundOutcome.Pending)]
    [InlineData("99", RefundOutcome.Pending)]
    [InlineData("41", RefundOutcome.Pending)]
    public async Task MoMo_gets_a_signed_request_and_unknown_codes_stay_pending(string code, RefundOutcome expected)
    {
        var wire = new Wire(_ => (200, $$"""{ "resultCode": {{code}}, "message": "m", "transId": 555 }"""));
        var gateway = new MomoRefundGateway(new Settings(MomoKeys), wire);
        Assert.Equal("50000", (await gateway.Quote(Paid(150_000, "4088878653"), 0, 50_000, default)).Amount);

        Assert.Equal(expected, (await gateway.Send(Paid(150_000, "4088878653"), Refund("50000", "VND"), default)).Outcome);
        var (request, body, _) = wire.Calls.Single();
        Assert.Equal("POST https://test-payment.momo.vn/v2/gateway/api/refund", request);
        var json = JsonNode.Parse(body);
        var raw = "accessKey=ak&amount=50000&description=Refund order #12&orderId=refund-12-key-1&partnerCode=MOMO&requestId=refund-12-key-1&transId=4088878653";
        Assert.Equal(Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes("sk"), Encoding.UTF8.GetBytes(raw))), (string)json["signature"]);
        Assert.Equal(50_000, (long)json["amount"]);
        Assert.Equal(4088878653, (long)json["transId"]);
    }
}
