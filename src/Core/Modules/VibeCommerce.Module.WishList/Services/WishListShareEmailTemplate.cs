using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Localization;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;

namespace VibeCommerce.Module.WishList.Services;

/// <param name="SenderId">The customer; their name and address are read when the email is sent, addresses are not kept in the queue's data.</param>
/// <param name="Url">The public page of the list.</param>
public sealed record WishListShareEmailData(long SenderId, string Message, string Url);

/// <summary>A customer's wish list sent to somebody they know. It lives in this Core module because the back office host sends it.</summary>
public class WishListShareEmailTemplate(IRepository<User> userRepository, EmailWriter writer, IStringLocalizerFactory localizerFactory) : EmailTemplate<WishListShareEmailData>
{
    private readonly IRepository<User> _userRepository = userRepository;
    private readonly EmailWriter _writer = writer;
    private readonly IStringLocalizer _localizer = localizerFactory.Create(null);

    public override string Type => EmailTypes.WishListShare;

    protected override async Task<EmailContent> Render(EmailJob job, WishListShareEmailData data, CancellationToken cancellationToken)
    {
        // The recipient should know who writes.
        var sender = await _userRepository.Query().Where(x => x.Id == data.SenderId && x.IsActive && !x.IsDeleted)
            .Select(x => new { x.FullName, x.Email }).FirstOrDefaultAsync(cancellationToken);
        return sender == null
            ? EmailContent.Skip("account-closed")
            : await _writer.Notice(_localizer["A wish list shared with you"], null,
                [_localizer["{0} would like to share their wish list with you.", $"{sender.FullName} ({sender.Email})"], data.Message],
                null, data.Url, _localizer["Open the wish list"]);
    }
}
