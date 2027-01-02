using VibeCommerce.Module.Core.ViewModels;
namespace VibeCommerce.Module.Core.BackOffice.ViewModels;

public class UserSearchOption
{
    /// <summary>Part of the name or email, or a phone number.</summary>
    public string Search { get; set; }

    public string Name { get; set; }

    public string Email { get; set; }
}
