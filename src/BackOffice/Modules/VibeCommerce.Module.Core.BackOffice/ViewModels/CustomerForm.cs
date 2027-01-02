using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

namespace VibeCommerce.Module.Core.BackOffice.ViewModels;

/// <summary>A customer account in the back office (roles are not edited here: new accounts get the "customer" role).</summary>
public class CustomerForm
{
    public long Id { get; set; }

    [Required(ErrorMessage = "The {0} field is required.")]
    public string FullName { get; set; }

    /// <summary>The affiliate who referred the customer (tags their next orders).</summary>
    public long? AffiliateId { get; set; }

    /// <summary>Required for a new account; an account made without one (order form, cash register) may stay without.</summary>
    [EmailAddress]
    public string Email { get; set; }

    public string PhoneNumber { get; set; }

    /// <summary>Required for a new account; on update, empty = keep the current password.</summary>
    public string Password { get; set; }

    /// <summary>Read only: a guest account (anonymous cart) rather than a registered customer.</summary>
    public bool IsGuest { get; set; }

    public IList<long> CustomerGroupIds { get; set; } = [];

    /// <summary>Read only.</summary>
    public DateTimeOffset? CreatedOn { get; set; }

    /// <summary>Read only: last sign-in on a storefront.</summary>
    public DateTimeOffset? LastSignedInOn { get; set; }
}

/// <summary>A delivery address saved by the customer.</summary>
public record CustomerAddressItem(long Id, string ContactName, string Phone, string Address, bool IsDefault);

/// <summary>A new customer typed in while creating an order: a name and a phone number are enough.</summary>
public class QuickCustomerForm
{
    public string FullName { get; set; }

    public string PhoneNumber { get; set; }

    /// <summary>Optional; with one the customer can sign in later through "forgot password".</summary>
    public string Email { get; set; }
}
