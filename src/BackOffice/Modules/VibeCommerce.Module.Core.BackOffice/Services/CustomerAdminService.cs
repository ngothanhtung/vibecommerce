using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Infrastructure.Web.SmartTable;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.Core.BackOffice.Services;

/// <summary>
/// Customer accounts (<see cref="AccountType.Customer"/>: registered customers and guests) and their customer groups.
/// Staff accounts are managed by <see cref="IStaffAdminService"/> and never show up here.
/// </summary>
public interface ICustomerAdminService
{
    /// <summary>Up to 5 customers matching a name and/or email (customer pickers).</summary>
    Task<IList<UserQuickSearchItem>> QuickSearch(UserSearchOption option);

    SmartTableResult<CustomerListItem> GetGrid(SmartTableParam param);

    Task<CustomerForm> Get(long id);

    /// <summary>The delivery addresses the customer saved, the default one first; null when there is no such customer.</summary>
    Task<IList<CustomerAddressItem>> GetAddresses(long id);

    /// <summary>Creates a registered customer (role "customer"; Identity validates email and password) and returns its id.</summary>
    Task<Result<long>> Create(CustomerForm model);

    /// <summary>Creates a registered customer without a password from a name, a phone number and maybe an email (order form).</summary>
    Task<Result<UserQuickSearchItem>> QuickCreate(QuickCustomerForm model);

    /// <summary>Saves the profile, groups and referring affiliate; sets a new password when one is given.</summary>
    Task<Result> Update(long id, CustomerForm model);

    /// <summary>Soft-deletes the account and locks it out.</summary>
    Task<Result> Delete(long id);
}

public class CustomerAdminService(IRepository<User> userRepository, UserManager<User> userManager, IRepository<Affiliate> affiliateRepository, IRepository<UserAddress> addressRepository) : ICustomerAdminService
{
    private readonly IRepository<UserAddress> _addressRepository = addressRepository;
    /// <summary>Seeded roles of customer accounts.</summary>
    public const long CustomerRoleId = 2, GuestRoleId = 3;

    private readonly IRepository<Affiliate> _affiliateRepository = affiliateRepository;
    private readonly IRepository<User> _userRepository = userRepository;
    private readonly UserManager<User> _userManager = userManager;

    /// <summary>Customer accounts, without the cash registers' technical "Khách lẻ" account (<see cref="WalkInCustomer"/>).</summary>
    private IQueryable<User> Customers() => _userRepository.Query()
        .Where(x => x.AccountType == AccountType.Customer && !x.IsDeleted && x.NormalizedUserName != WalkInCustomer.NormalizedUserName);

    /// <summary>Customers whose name or email contains the term, or whose phone number does when it is typed like one.</summary>
    private static IQueryable<User> Search(IQueryable<User> query, string term)
    {
        if (string.IsNullOrWhiteSpace(term))
        {
            return query;
        }

        var byText = query.WhereContainsTextInAny(term, x => x.FullName, x => x.Email).Select(x => x.Id);
        var phone = TextSearch.PhoneDigits(term);
        return query.Where(x => byText.Contains(x.Id)
            || (phone != null && x.PhoneNumber.Replace(" ", "").Replace(".", "").Replace("-", "").Contains(phone)));
    }

    public async Task<IList<UserQuickSearchItem>> QuickSearch(UserSearchOption option)
    {
        var query = Search(Customers(), option.Search);
        if (!string.IsNullOrWhiteSpace(option.Name))
        {
            query = query.WhereContainsText(x => x.FullName, option.Name);
        }

        if (!string.IsNullOrWhiteSpace(option.Email))
        {
            query = query.WhereContainsText(x => x.Email, option.Email);
        }

        return await query.OrderBy(x => x.FullName).ThenBy(x => x.Id).Take(5).Select(x => new UserQuickSearchItem(x.Id, x.FullName, x.Email, x.PhoneNumber)).ToListAsync();
    }

    public SmartTableResult<CustomerListItem> GetGrid(SmartTableParam param)
    {
        var query = Customers()
            .Include(x => x.Roles).ThenInclude(x => x.Role)
            .Include(x => x.CustomerGroups).ThenInclude(x => x.CustomerGroup)
            .AsQueryable();

        var filter = param.ReadFilter<CustomerGridFilter>();
        if (!string.IsNullOrWhiteSpace(filter.Email))
        {
            query = query.WhereContainsText(x => x.Email, filter.Email);
        }

        if (!string.IsNullOrWhiteSpace(filter.FullName))
        {
            query = query.WhereContainsText(x => x.FullName, filter.FullName);
        }

        query = Search(query, filter.Search);

        if (filter.RoleId.HasValue)
        {
            query = query.Where(x => x.Roles.Any(r => r.RoleId == filter.RoleId.Value));
        }

        if (filter.CustomerGroupId.HasValue)
        {
            query = query.Where(x => x.CustomerGroups.Any(g => g.CustomerGroupId == filter.CustomerGroupId.Value));
        }

        if (filter.CustomerGroupIds.Count > 0)
        {
            query = query.Where(x => x.CustomerGroups.Any(g => filter.CustomerGroupIds.Contains(g.CustomerGroupId)));
        }

        query = query.WhereInDateRange(x => x.CreatedOn, filter.Created);

        return query.ToSmartTableResultNoProjection(param,
            user => new CustomerListItem(user.Id, user.Email, user.FullName, user.PhoneNumber, user.CreatedOn,
                user.Roles.Select(x => x.Role.Name), user.CustomerGroups.Select(x => x.CustomerGroup.Name)));
    }

    public async Task<CustomerForm> Get(long id)
    {
        var user = await Customers()
            .Include(x => x.Roles)
            .Include(x => x.CustomerGroups)
            .FirstOrDefaultAsync(x => x.Id == id);
        return user == null ? null : new CustomerForm
        {
            Id = user.Id,
            FullName = user.FullName,
            Email = user.Email,
            PhoneNumber = user.PhoneNumber,
            AffiliateId = user.AffiliateId,
            CreatedOn = user.CreatedOn,
            LastSignedInOn = user.LastSignedInOn,
            IsGuest = user.Roles.All(x => x.RoleId == GuestRoleId),
            CustomerGroupIds = [.. user.CustomerGroups.Select(x => x.CustomerGroupId)]
        };
    }

    public async Task<IList<CustomerAddressItem>> GetAddresses(long id)
    {
        var customer = await Customers().Where(x => x.Id == id).Select(x => new { x.DefaultShippingAddressId }).FirstOrDefaultAsync();
        if (customer == null)
        {
            return null;
        }

        var rows = await _addressRepository.Query()
            .Where(x => x.UserId == id && x.AddressType == AddressType.Shipping)
            .OrderByDescending(x => x.LastUsedOn).ThenBy(x => x.Id)
            .Select(x => new
            {
                x.Id, x.Address.ContactName, x.Address.Phone, x.Address.AddressLine1, x.Address.AddressLine2, x.Address.City, x.Address.ZipCode,
                District = x.Address.District.Name, State = x.Address.StateOrProvince.Name, Country = x.Address.Country.Name
            })
            .ToListAsync();
        return [.. rows
            .Select(x => new CustomerAddressItem(x.Id, x.ContactName, x.Phone,
                string.Join(", ", new[] { x.AddressLine1, x.AddressLine2, x.District, x.City, x.State, x.ZipCode, x.Country }.Where(p => !string.IsNullOrWhiteSpace(p))),
                x.Id == customer.DefaultShippingAddressId))
            .OrderByDescending(x => x.IsDefault)];
    }

    public async Task<Result<long>> Create(CustomerForm model)
    {
        if (string.IsNullOrWhiteSpace(model.Email))
        {
            return Result.Fail<long>("Enter the customer's email.");
        }

        if (string.IsNullOrEmpty(model.Password))
        {
            return Result.Fail<long>("Enter a password for the new account.");
        }

        if (!await AffiliateUsable(model.AffiliateId, null))
        {
            return Result.Fail<long>(AffiliateNotFound);
        }

        var user = new User
        {
            AccountType = AccountType.Customer,
            UserName = model.Email,
            Email = model.Email,
            FullName = model.FullName,
            PhoneNumber = model.PhoneNumber,
            AffiliateId = model.AffiliateId
        };
        user.Roles.Add(new UserRole { RoleId = CustomerRoleId, User = user });
        SyncCustomerGroups(model, user);

        var result = await _userManager.CreateAsync(user, model.Password);
        return result.Succeeded ? Result.Ok(user.Id) : Result.Fail<long>(result.Describe());
    }

    public async Task<Result<UserQuickSearchItem>> QuickCreate(QuickCustomerForm model)
    {
        var name = model.FullName?.Trim();
        if (string.IsNullOrEmpty(name))
        {
            return Result.Fail<UserQuickSearchItem>("Enter the customer's full name.");
        }

        var phone = model.PhoneNumber?.Trim();
        if (TextSearch.PhoneDigits(phone) is not { Length: >= 6 })
        {
            return Result.Fail<UserQuickSearchItem>("Invalid phone number.");
        }

        var email = string.IsNullOrWhiteSpace(model.Email) ? null : model.Email.Trim();
        if (email != null)
        {
            if (!new EmailAddressAttribute().IsValid(email) || email.EndsWith(WalkInCustomer.NoEmailDomain, StringComparison.OrdinalIgnoreCase))
            {
                return Result.Fail<UserQuickSearchItem>("Invalid email.");
            }

            // Emails are the user names of every account type: customers, staff and portal accounts.
            var normalized = _userManager.NormalizeEmail(email);
            if (await _userRepository.Query().AnyAsync(x => x.NormalizedEmail == normalized || x.NormalizedUserName == normalized))
            {
                return Result.Fail<UserQuickSearchItem>("This email is already used by another account.");
            }
        }

        var user = new User
        {
            AccountType = AccountType.Customer,
            UserName = email ?? $"order-{Guid.NewGuid():N}{WalkInCustomer.NoEmailDomain}",
            Email = email,
            FullName = name,
            PhoneNumber = phone
        };
        user.Roles.Add(new UserRole { RoleId = CustomerRoleId, User = user });

        var result = await _userManager.CreateAsync(user);
        return result.Succeeded
            ? Result.Ok(new UserQuickSearchItem(user.Id, user.FullName, user.Email, user.PhoneNumber))
            : Result.Fail<UserQuickSearchItem>(result.Describe());
    }

    public async Task<Result> Update(long id, CustomerForm model)
    {
        var user = await Customers()
            .Include(x => x.CustomerGroups)
            .FirstOrDefaultAsync(x => x.Id == id);
        if (user == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        if (!await AffiliateUsable(model.AffiliateId, user.AffiliateId))
        {
            return Result.Fail(AffiliateNotFound);
        }

        // An account made with a name and a phone number only keeps its technical user name until it gets an email.
        var email = string.IsNullOrWhiteSpace(model.Email) ? null : model.Email.Trim();
        if (email == null && user.Email != null)
        {
            return Result.Fail("Enter the customer's email.");
        }

        if (email != null)
        {
            user.Email = email;
            user.UserName = email;
        }

        user.FullName = model.FullName;
        user.PhoneNumber = model.PhoneNumber;
        user.AffiliateId = model.AffiliateId;
        SyncCustomerGroups(model, user);

        var result = await _userManager.UpdateAsync(user);
        if (!result.Succeeded)
        {
            return Result.Fail(result.Describe());
        }

        return string.IsNullOrEmpty(model.Password) ? Result.Ok() : await _userManager.SetPassword(user, model.Password);
    }

    public async Task<Result> Delete(long id)
    {
        var user = await Customers().FirstOrDefaultAsync(x => x.Id == id);
        if (user == null)
        {
            return Result.Fail(ResultErrors.NotFound);
        }

        user.IsDeleted = true;
        user.LockoutEnabled = true;
        user.LockoutEnd = DateTimeOffset.UtcNow.AddYears(200);
        await _userRepository.SaveChangesAsync();
        return Result.Ok();
    }

    private const string AffiliateNotFound = "The affiliate does not exist or has been deleted.";

    /// <summary>No affiliate, the one already set, or one not deleted.</summary>
    private async Task<bool> AffiliateUsable(long? affiliateId, long? current) =>
        affiliateId == null || affiliateId == current || await _affiliateRepository.Query().AnyAsync(x => x.Id == affiliateId && !x.IsDeleted);

    private static void SyncCustomerGroups(CustomerForm model, User user)
    {
        foreach (var groupId in model.CustomerGroupIds.Where(groupId => user.CustomerGroups.All(x => x.CustomerGroupId != groupId)))
        {
            user.CustomerGroups.Add(new CustomerGroupUser { CustomerGroupId = groupId, User = user });
        }

        foreach (var removed in user.CustomerGroups.Where(x => !model.CustomerGroupIds.Contains(x.CustomerGroupId)).ToList())
        {
            removed.User = null;
            user.CustomerGroups.Remove(removed);
        }
    }
}

/// <summary>Identity helpers shared by the customer and staff admin services.</summary>
public static class AccountAdminExtensions
{
    public static string Describe(this IdentityResult result) => string.Join(" ", result.Errors.Select(x => x.Description));

    /// <summary>Replaces the password (validated by the password policy); the security stamp changes, so other sessions end.</summary>
    public static async Task<Result> SetPassword(this UserManager<User> userManager, User user, string password)
    {
        var token = await userManager.GeneratePasswordResetTokenAsync(user);
        var result = await userManager.ResetPasswordAsync(user, token, password);
        return result.Succeeded ? Result.Ok() : Result.Fail(result.Describe());
    }
}
