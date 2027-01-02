using System;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.IntegrationTests.BackOffice;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.FrontStore.Services;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.Services;
using VibeCommerce.Module.Pricing.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.Emails;

/// <summary>Invitations and password resets through the queue (M10, links of M12, M15).</summary>
[Collection(PosCollection.Name)]
public partial class AccountEmailTests(PosApiFactory factory) : EmailTests(factory)
{
    private const string Page = "https://shop.example.test/Core/Account/ResetPassword";

    public override async Task InitializeAsync()
    {
        await base.InitializeAsync();
        await Set(("Emails.QueuedTypes", string.Join(',', EmailTypes.Movable)), ("BackOffice:BaseUrl", "https://admin.example.test/"), ("FrontStore:BaseUrl", "https://shop.example.test"));
    }

    private Task<User> Account(AccountType type = AccountType.Customer, string password = "Cu123456") => Factory.InScope(async services =>
    {
        var user = await TestData.Customer(services.GetRequiredService<VibeDbContext>());
        var users = services.GetRequiredService<UserManager<User>>();
        user = await users.FindByIdAsync(user.Id.ToString());
        user.AccountType = type;
        Assert.True((password == null ? await users.UpdateAsync(user) : await users.AddPasswordAsync(user, password)).Succeeded);
        return user;
    });

    private async Task<EmailJob> Queue(User user, bool invite = false)
    {
        var sent = await Factory.InScope(services => invite ? services.GetRequiredService<IAccountEmails>().SendInvite(user, Page) : services.GetRequiredService<IAccountEmails>().SendPasswordReset(user, Page));
        return await Job(sent.JobId.Value);
    }

    private Task Change(long userId, Action<User> change) => Db(async db =>
    {
        change(await db.Set<User>().SingleAsync(x => x.Id == userId));
        return await db.SaveChangesAsync();
    });

    /// <summary>M10</summary>
    [Fact]
    public async Task Links_that_are_of_no_use_any_more_are_not_sent()
    {
        var late = await Account();
        var lateJob = await Queue(late);
        Assert.InRange((lateJob.ExpiresOn.Value - lateJob.CreatedOn).TotalMinutes, 59, 61);
        await Db(db => db.Set<EmailJob>().Where(x => x.Id == lateJob.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.ExpiresOn, DateTimeOffset.UtcNow.AddSeconds(-1))));

        var locked = await Account();
        var lockedJob = await Queue(locked);
        await Change(locked.Id, x => x.IsActive = false);

        var invited = await Account(AccountType.Vendor, password: null);
        var inviteJob = await Queue(invited, invite: true);
        Assert.InRange((inviteJob.ExpiresOn.Value - inviteJob.CreatedOn).TotalHours, 23.9, 24.1);
        await Factory.InScope(async services =>
        {
            var users = services.GetRequiredService<UserManager<User>>();
            Assert.True((await users.AddPasswordAsync(await users.FindByIdAsync(invited.Id.ToString()), "Moi12345")).Succeeded);
        });

        var moved = await Account();
        var movedJob = await Queue(moved);
        await Change(moved.Id, x => x.Email = "moved-" + x.Email);

        await Run();
        await Worker().Recover();

        Assert.Equal(0, Smtp.Connections);
        foreach (var (job, code) in new[] { (lateJob, "expired"), (lockedJob, "account-closed"), (inviteJob, "invitation-accepted"), (movedJob, "address-changed") })
        {
            var now = await Job(job.Id);
            Assert.Equal((EmailJobStatus.Expired, code, 0), (now.Status, now.LastErrorCode, now.AttemptCount));
            await Factory.InScope(async services =>
            {
                var log = services.New<EmailJobAdminService>();
                var form = new EmailJobActionForm { RequestId = Guid.NewGuid(), Reason = "r" };
                Assert.Equal(EmailJobAdminService.AccountLink, (await log.Retry(job.Id, form)).Error);
                Assert.Equal(EmailJobAdminService.AccountLink, (await log.Resend(job.Id, form)).Error);
                var detail = await log.Get(job.Id);
                Assert.False(detail.CanRetry || detail.CanResend);
            });
        }
    }

    /// <summary>M12: the address comes from the configuration; the code works.</summary>
    [Theory]
    [InlineData(AccountType.Customer)]
    [InlineData(AccountType.Vendor)]
    [InlineData(AccountType.Shipper)]
    public async Task The_link_opens_the_configured_page_with_a_code_that_works(AccountType type)
    {
        var user = await Account(type);
        var job = await Queue(user);
        Assert.Equal(EmailLane.Critical, job.Lane);
        await Run();

        var (code, link) = Link(Assert.Single(Smtp.To(user.Email)));
        Assert.StartsWith(Page + "?email=", link);
        Assert.Contains(link, Assert.Single(Smtp.To(user.Email)).TextBody);
        await Factory.InScope(async services =>
        {
            var users = services.GetRequiredService<UserManager<User>>();
            code = type == AccountType.Customer ? Uri.UnescapeDataString(code) : PasswordResetCode.Decode(code);
            Assert.True((await users.ResetPasswordAsync(await users.FindByIdAsync(user.Id.ToString()), code, "Moi12345")).Succeeded);
        });
    }

    [Fact]
    public async Task Several_clicks_while_the_email_waits_make_one_email()
    {
        var user = await Account();
        var jobs = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => Queue(user)));
        Assert.Single(jobs.Select(x => x.Id).Distinct());
        await Run();
        // That one is gone: asking again is a new one.
        Assert.NotEqual(jobs[0].Id, (await Queue(user)).Id);
    }

    [Fact]
    public async Task Forgetting_the_password_says_nothing_about_who_has_an_account()
    {
        var staff = await Account(AccountType.Staff);
        foreach (var email in new[] { "nobody@example.test", staff.Email })
        {
            await Factory.InScope(services => services.New<CustomerAccountService>(Log.For<CustomerAccountService>()).SendPasswordReset(email, Page));
        }

        Assert.Empty(await Jobs(EmailTypes.PasswordReset));
        var customer = await Account();
        await Factory.InScope(services => services.New<CustomerAccountService>(Log.For<CustomerAccountService>()).SendPasswordReset(customer.Email, Page));
        Assert.Single(await Jobs(EmailTypes.PasswordReset));
    }

    [Fact]
    public async Task A_staff_account_and_its_invitation_are_saved_together()
    {
        var email = TestData.Unique("staff") + "@example.test";
        var created = await Factory.InScope(services => services.New<StaffAdminService>(services.New<StaffAccountEmailService>())
            .Create(new StaffForm { FullName = "Nhân viên", Email = email, SendInvite = true, IsActive = true, RoleIds = [StaffAdminService.AdminRoleId] }));
        Assert.True(created.Success, created.Error);
        Assert.Null(created.Value.Warning);

        var job = Assert.Single(await Jobs(EmailTypes.AccountInvitation));
        Assert.Equal((created.Value.EmailJobId, created.Value.Id), (job.Id, job.RecipientUserId.Value));
        await Run();
        Assert.StartsWith("https://admin.example.test/reset-password?email=", Link(Assert.Single(Smtp.To(email))).Link);
        Assert.Contains("&invite=1", Link(Assert.Single(Smtp.To(email))).Link);
        await Db(db => db.Set<User>().Where(x => x.Id == created.Value.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsActive, false)));
    }

    /// <summary>M15</summary>
    [Fact]
    public async Task No_code_password_or_whole_address_is_in_logs_answers_or_the_queue()
    {
        Factory.Services.GetRequiredService<ILoggerFactory>().AddProvider(Log);
        const string SmtpPassword = "smtp-secret-1", GiftCode = "GIFT-CODE-TEST-0001";
        await Set(("SmtpUsername", "mailbox@store.test"), ("SmtpPassword", "wrong-" + SmtpPassword));
        Smtp.Password = SmtpPassword;
        var user = await Account();
        var recipient = TestData.Unique("gift") + "@example.test";
        await Queue(user);
        await Factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var card = new GiftCard { Type = GiftCardType.Virtual, Amount = 100_000, RemainingAmount = 100_000, IsActivated = true, Code = TestData.Unique(GiftCode), RecipientEmail = recipient, SenderName = "Bạn" };
            db.Add(card);
            await db.SaveChangesAsync();
            Assert.True(await services.GetRequiredService<IGiftCardEmailService>().NotifyRecipient(card));
        });

        // Refused sign-in, then a server that quotes the address, then success.
        await Run();
        await Set(("SmtpPassword", SmtpPassword));
        await Db(db => db.Set<EmailJob>().ExecuteUpdateAsync(s => s.SetProperty(x => x.AvailableOn, DateTimeOffset.UtcNow.AddMinutes(-1))));
        Smtp.Answer(SmtpAnswer.NoSuchMailbox);
        await Run();
        Assert.Single(Smtp.Received);
        var refused = (await Db(db => db.Set<EmailJob>().AsNoTracking().ToListAsync())).Single(x => x.Status == EmailJobStatus.Failed);
        await Db(db => db.Set<EmailJob>().Where(x => x.Id == refused.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.Status, EmailJobStatus.Retrying).SetProperty(x => x.AvailableOn, DateTimeOffset.UtcNow.AddMinutes(-1))));
        await Run();

        var code = Link(Assert.Single(Smtp.To(user.Email))).Code;
        Assert.Contains(GiftCode, Assert.Single(Smtp.To(recipient)).HtmlBody);
        var jobs = await Db(db => db.Set<EmailJob>().AsNoTracking().ToListAsync());
        var answers = await Factory.InScope(async services =>
        {
            var log = services.New<EmailJobAdminService>();
            return string.Join('\n', [VibeJson.Serialize(log.GetGrid(BackOfficeServices.Grid("Search", "")).Items), VibeJson.Serialize(await log.Get(jobs[0].Id)), VibeJson.Serialize(await log.Get(jobs[1].Id))]);
        });
        Assert.Contains("b***@", EmailPrivacy.Mask("buyer@example.test"));
        Assert.Contains("is not here", answers);
        foreach (var (where, text) in new[] { ("logs", string.Join('\n', Log.Lines)), ("answers", answers), ("payload", string.Join('\n', jobs.Select(x => x.Payload))) })
        {
            Assert.NotEmpty(text);
            foreach (var secret in new[] { code, Uri.UnescapeDataString(code), GiftCode, SmtpPassword, user.Email, recipient })
            {
                Assert.False(text.Contains(secret, StringComparison.OrdinalIgnoreCase), $"{where} hold {secret}");
            }
        }
    }

    private static (string Code, string Link) Link(MimeKit.MimeMessage message)
    {
        var link = System.Net.WebUtility.HtmlDecode(Href().Match(message.HtmlBody).Groups[1].Value);
        return (Regex.Match(link, "[?&]code=([^&]+)").Groups[1].Value, link);
    }

    [GeneratedRegex("href=\"([^\"]*code=[^\"]*)\"")]
    private static partial Regex Href();
}
