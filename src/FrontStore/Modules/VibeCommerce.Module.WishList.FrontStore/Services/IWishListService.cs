using System.Threading.Tasks;
using VibeCommerce.Infrastructure;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.WishList.FrontStore.Services;

public interface IWishListService
{
    /// <summary>Emails one person may send a day: the text is theirs and goes to any address.</summary>
    const int MaxSharesPerDay = 5;

    const string TooManyShares = "wishlist-share-limit";

    const string ShareFailed = "wishlist-share-failed";

    string GenerateSharingCode(long wishListId);

    /// <summary>
    /// Queues an email with the address of the customer's wish list. <paramref name="publicListPage"/> + sharing code is the
    /// page (an address from the configuration). Errors: <see cref="TooManyShares"/>, <see cref="ShareFailed"/>.
    /// </summary>
    Task<Result> Share(User user, string email, string message, string publicListPage);
}
