namespace VibeCommerce.Module.Core.BackOffice.ViewModels;

/// <param name="Pending">New database whose setup wizard has not been finished.</param>
/// <param name="HasProducts">Loading sample data would delete products.</param>
/// <param name="UsesDefaultPassword">The signed-in administrator still has the public default password (development only).</param>
public record SetupState(bool Pending, bool HasProducts, bool UsesDefaultPassword, string TimeZoneId);

public class SetupTimeZoneForm
{
    /// <summary>IANA id, e.g. Asia/Ho_Chi_Minh.</summary>
    public string TimeZoneId { get; set; }
}
