using System;
using System.Globalization;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using VibeCommerce.Module.Payments.Models;

namespace VibeCommerce.Module.Payments.BackOffice.Services.Refunds;

public enum RefundOutcome
{
    Succeeded,

    /// <summary>Accepted but not finished, or no clear answer: the money may be on its way, so nothing may be sent again.</summary>
    Pending,

    /// <summary>Clearly refused: no money moved.</summary>
    Failed,

    /// <summary>Only from <see cref="IRefundGateway.Check"/>: the gateway knows no such refund.</summary>
    NotFound
}

public record RefundAnswer(RefundOutcome Outcome, string RefundId = null, string Message = null);

/// <summary>What the gateway will give back, in the currency it charged; <c>Problem</c> when it cannot.</summary>
public record RefundQuote(string Amount, string Currency, string Problem = null);

/// <summary>
/// Gives money back through the gateway that took it. <see cref="Quote"/> moves no money; its amount is saved on the refund
/// before <see cref="Send"/>, which must use <see cref="PaymentRefund.GatewayKey"/> so the gateway runs it at most once.
/// </summary>
public interface IRefundGateway
{
    /// <summary><see cref="Payment.PaymentMethod"/> of the payments it handles.</summary>
    string PaymentMethod { get; }

    Task<bool> IsConfigured();

    /// <param name="alreadyRefunded">Given back before from this payment (store currency), pending refunds included.</param>
    Task<RefundQuote> Quote(Payment payment, decimal alreadyRefunded, decimal amount, CancellationToken cancellationToken);

    Task<RefundAnswer> Send(Payment payment, PaymentRefund refund, CancellationToken cancellationToken);

    /// <summary>Looks a pending refund up without moving money.</summary>
    Task<RefundAnswer> Check(Payment payment, PaymentRefund refund, CancellationToken cancellationToken);
}

public static class RefundMath
{
    /// <summary>
    /// The part of what the gateway charged (<paramref name="charged"/>, in its smallest unit) that belongs to a refund. It is the
    /// difference of two running totals, so partial refunds always add up to exactly what was charged, whatever the
    /// currency conversion and rounding of the payment were.
    /// </summary>
    public static long Share(long charged, decimal paid, decimal alreadyRefunded, decimal amount)
    {
        if (paid <= 0 || amount <= 0)
        {
            return 0;
        }

        return Part(alreadyRefunded + amount) - Part(alreadyRefunded);

        long Part(decimal value) => value >= paid ? charged : (long)decimal.Round(charged * value / paid, MidpointRounding.AwayFromZero);
    }

    public static string Format(long units, int decimals) =>
        (units / (decimal)Math.Pow(10, decimals)).ToString(decimals == 0 ? "0" : "0." + new string('0', decimals), CultureInfo.InvariantCulture);
}

/// <summary>One HTTP call to a gateway: no answer (network, timeout, unreadable body) is <c>Status = 0</c>, never an exception.</summary>
public record GatewayResponse(int Status, JsonObject Body)
{
    public bool IsSuccess => Status is >= 200 and < 300;

    /// <summary>
    /// The gateway understood the request and refused it. Server errors, timeouts and "already being processed" (409, 429) are
    /// not refusals: the refund may have gone through.
    /// </summary>
    public bool IsRefusal => Status is >= 400 and < 500 and not (408 or 409 or 425 or 429);

    public static async Task<GatewayResponse> Send(HttpClient client, HttpRequestMessage message, CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(TimeSpan.FromSeconds(40));
        try
        {
            using var response = await client.SendAsync(message, timeout.Token);
            var content = await response.Content.ReadAsStringAsync(timeout.Token);
            var body = string.IsNullOrWhiteSpace(content) ? [] : JsonNode.Parse(content) as JsonObject ?? [];
            return new GatewayResponse((int)response.StatusCode, body);
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or JsonException)
        {
            return new GatewayResponse(0, []);
        }
    }
}
