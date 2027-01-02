using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.Extensions;

/// <summary>
/// Staff, vendor and shipper passwords: at least 8 characters with a letter and a digit (customers keep the store's looser
/// rule, see the Identity options in Hosting).
/// </summary>
public class StaffPasswordValidator : IPasswordValidator<User>
{
    public const int MinLength = 8;

    public Task<IdentityResult> ValidateAsync(UserManager<User> manager, User user, string password)
    {
        if (user.AccountType == AccountType.Customer || password == null)
        {
            return Task.FromResult(IdentityResult.Success);
        }

        if (password.Length < MinLength || !password.Any(char.IsLetter) || !password.Any(char.IsDigit))
        {
            return Task.FromResult(IdentityResult.Failed(new IdentityError
            {
                Code = "StaffPasswordTooWeak",
                Description = "The password needs at least 8 characters with letters and digits."
            }));
        }

        if (password == DefaultAdmin.Password)
        {
            return Task.FromResult(IdentityResult.Failed(new IdentityError
            {
                Code = "StaffPasswordIsDefault",
                Description = "This is the default password, which everyone knows. Choose another one."
            }));
        }

        return Task.FromResult(IdentityResult.Success);
    }
}
