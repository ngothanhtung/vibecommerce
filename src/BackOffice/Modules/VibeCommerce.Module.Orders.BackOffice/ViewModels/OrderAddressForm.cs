using System.ComponentModel.DataAnnotations;

namespace VibeCommerce.Module.Orders.BackOffice.ViewModels;

/// <summary>An order's delivery or billing address as the admin edits it.</summary>
public class OrderAddressForm
{
    [Required(ErrorMessage = "Nhập tên người nhận.")]
    [StringLength(450)]
    public string ContactName { get; set; }

    [StringLength(450)]
    public string Phone { get; set; }

    [Required(ErrorMessage = "Nhập địa chỉ.")]
    [StringLength(450)]
    public string AddressLine1 { get; set; }

    [StringLength(450)]
    public string AddressLine2 { get; set; }

    [StringLength(450)]
    public string City { get; set; }

    [StringLength(450)]
    public string ZipCode { get; set; }

    public long? DistrictId { get; set; }

    public long StateOrProvinceId { get; set; }

    [Required(ErrorMessage = "Chọn quốc gia.")]
    public string CountryId { get; set; }
}

public class OrderAddressesForm
{
    [Required]
    public OrderAddressForm Shipping { get; set; }

    /// <summary>Null = the same as the delivery address.</summary>
    public OrderAddressForm Billing { get; set; }
}

/// <summary>Both addresses with the ids the form needs, and whether they can still be changed.</summary>
/// <param name="Problem">Why they cannot be changed (already shipped, sold at the counter…), or null.</param>
/// <param name="Billing">Null = the same as the delivery address.</param>
public record OrderAddresses(OrderAddressForm Shipping, OrderAddressForm Billing, string Problem);
