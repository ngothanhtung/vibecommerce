using System;
using System.Globalization;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.WishList.Services;

namespace VibeCommerce.Module.WishList.FrontStore.Services;

public class WishListService(IRepository<Models.WishList> wishListRepository, IRepository<EmailJob> emailJobRepository, IRepository<User> userRepository, IEmailQueue emailQueue) : IWishListService
{
    private readonly IRepository<Models.WishList> _wishListRepository = wishListRepository;
    private readonly IRepository<EmailJob> _emailJobRepository = emailJobRepository;
    private readonly IRepository<User> _userRepository = userRepository;
    private readonly IEmailQueue _emailQueue = emailQueue;

    public async Task<Result> Share(User user, string email, string message, string publicListPage)
    {
        using var transaction = _wishListRepository.BeginTransaction();
        // One share of this customer after the other, so several at once cannot pass the limit together.
        await _userRepository.Query().Where(x => x.Id == user.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.LatestUpdatedOn, x => x.LatestUpdatedOn));
        var since = DateTimeOffset.UtcNow.AddDays(-1);
        if (await _emailJobRepository.Query().CountAsync(x => x.Type == EmailTypes.WishListShare && x.BusinessType == "user" && x.BusinessId == user.Id && x.CreatedOn > since)
            >= IWishListService.MaxSharesPerDay)
        {
            return Result.Fail(IWishListService.TooManyShares);
        }

        var wishList = await _wishListRepository.Query().FirstOrDefaultAsync(x => x.UserId == user.Id);
        if (wishList == null)
        {
            wishList = new Models.WishList { UserId = user.Id };
            _wishListRepository.Add(wishList);
            await _wishListRepository.SaveChangesAsync();
        }

        wishList.SharingCode ??= GenerateSharingCode(wishList.Id);
        await _wishListRepository.SaveChangesAsync();
        var job = await _emailQueue.Enqueue(new EmailRequest
        {
            Key = $"wishlist:{wishList.Id}:share:{Guid.NewGuid():N}:friend",
            Type = EmailTypes.WishListShare,
            RecipientEmail = email,
            // The sender writes: their language.
            Locale = CultureInfo.CurrentUICulture.Name,
            BusinessType = "user",
            BusinessId = user.Id,
            Data = new WishListShareEmailData(user.Id, message, publicListPage + wishList.SharingCode)
        });
        if (job == null)
        {
            return Result.Fail(IWishListService.ShareFailed);
        }

        await transaction.CommitAsync();
        return Result.Ok();
    }

    public string GenerateSharingCode(long wishListId)
    {
        Random rnd = new Random();
        int randomNumber = rnd.Next(1, 1000);
        string input = wishListId.ToString() + DateTime.Now + randomNumber.ToString();

        using SHA256 shaHash = SHA256.Create();
        byte[] data = shaHash.ComputeHash(Encoding.UTF8.GetBytes(input));

        StringBuilder sBuilder = new StringBuilder();

        for (int i = 0; i < data.Length; i++)
        {
            sBuilder.Append(data[i].ToString("x2"));
        }

        string sharingCode = sBuilder.ToString();

        return sharingCode;
    }
}
