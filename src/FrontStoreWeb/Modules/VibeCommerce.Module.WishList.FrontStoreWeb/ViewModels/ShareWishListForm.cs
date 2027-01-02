using System.ComponentModel.DataAnnotations;

namespace VibeCommerce.Module.WishList.FrontStoreWeb.ViewModels;

public class ShareWishListForm
{
    [Required(ErrorMessage = "The {0} field is required.")]
    [EmailAddress(ErrorMessage = "The {0} field is not a valid e-mail address.")]
    public string EmailAddress { get; set; }
    
    [Required(ErrorMessage = "The {0} field is required.")]
    [StringLength(1000, ErrorMessage = "The {0} must be at most {1} characters long.")]
    public string Message { get; set; }
}
