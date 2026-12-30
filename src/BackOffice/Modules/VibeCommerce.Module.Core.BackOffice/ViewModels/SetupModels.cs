namespace VibeCommerce.Module.Core.BackOffice.ViewModels;

/// <param name="Pending">New database whose setup wizard has not been finished.</param>
/// <param name="HasProducts">Loading sample data would delete products.</param>
/// <param name="CurrencyCode">The store's currency; null when it is not one the wizard offers.</param>
/// <param name="UsesDefaultPassword">The signed-in administrator still has the public default password (development only).</param>
public record SetupState(bool Pending, bool HasProducts, bool UsesDefaultPassword, string TimeZoneId, string CurrencyCode, int CurrencyDecimalPlaces);

public class SetupCurrencyForm
{
    /// <summary>One of <see cref="Data.StoreCurrency.All"/>, e.g. USD.</summary>
    public string CurrencyCode { get; set; }

    /// <summary>Decimals shown in amounts, 0 to 4; null = the usual ones of the currency.</summary>
    public int? DecimalPlaces { get; set; }
}

public class SetupTimeZoneForm
{
    /// <summary>IANA id, e.g. Asia/Ho_Chi_Minh.</summary>
    public string TimeZoneId { get; set; }
}
