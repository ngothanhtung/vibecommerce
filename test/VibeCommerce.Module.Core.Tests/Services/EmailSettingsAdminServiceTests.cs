using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Localization;
using Microsoft.Extensions.Logging.Abstractions;
using MockQueryable;
using Moq;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using Xunit;

namespace VibeCommerce.Module.Core.Tests.Services;

public class EmailSettingsAdminServiceTests
{
    private readonly List<AppSetting> _rows =
    [
        new("SmtpServer") { Value = "smtp.example.com" }, new("SmtpPort") { Value = "587" },
        new("SmtpUsername") { Value = "shop@example.com" }, new("SmtpPassword") { Value = "saved" }
    ];

    private readonly List<AppSetting> _added = [];

    private EmailSettingsAdminService Service()
    {
        var repository = new Mock<IRepositoryWithTypedId<AppSetting, string>>();
        repository.Setup(x => x.Query()).Returns(_rows.BuildMock());
        repository.Setup(x => x.Add(It.IsAny<AppSetting>())).Callback<AppSetting>(_added.Add);
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(_rows.ToDictionary(x => x.Id, x => x.Value)).Build();
        return new EmailSettingsAdminService(repository.Object, configuration, Mock.Of<IEmailSender>(), Mock.Of<IStringLocalizerFactory>(), NullLogger<EmailSettingsAdminService>.Instance);
    }

    private static EmailSettingsForm Form(string server = "smtp.example.com", string username = "shop@example.com", string password = "") =>
        new() { SmtpServer = server, SmtpPort = 2525, SmtpUsername = username, SmtpPassword = password };

    private string Saved(string key) => _rows.Single(x => x.Id == key).Value;

    [Fact]
    public async Task An_empty_password_keeps_the_saved_one_for_the_same_mailbox()
    {
        Assert.True((await Service().Save(Form())).Success);
        Assert.Equal("saved", Saved("SmtpPassword"));
        Assert.Equal("2525", Saved("SmtpPort"));
    }

    [Theory]
    [InlineData("smtp.attacker.test", "shop@example.com")]
    [InlineData("smtp.example.com", "other@example.com")]
    public async Task Another_server_or_mailbox_needs_the_password_again(string server, string username)
    {
        Assert.False((await Service().Save(Form(server, username))).Success);
        Assert.Equal("smtp.example.com", Saved("SmtpServer"));
        Assert.True((await Service().Save(Form(server, username, "new"))).Success);
        Assert.Equal("new", Saved("SmtpPassword"));
    }

    [Fact]
    public async Task A_user_name_that_is_no_address_needs_a_sender_address()
    {
        var form = Form(username: "apikey", password: "x");
        Assert.False((await Service().Save(form)).Success);
        form.SmtpFromAddress = "not an address";
        Assert.False((await Service().Save(form)).Success);
        form.SmtpFromAddress = "shop@example.com";
        form.SmtpReplyTo = "nobody";
        Assert.False((await Service().Save(form)).Success);
        form.SmtpReplyTo = "help@example.com";
        form.SmtpFromName = "Shop\r\nBcc: a@example.com";
        Assert.False((await Service().Save(form)).Success);
        form.SmtpFromName = "Cửa hàng";
        Assert.True((await Service().Save(form)).Success);
        _added.Single(x => x.Id == "SmtpFromAddress" && x.Value == "shop@example.com");
    }

    [Fact]
    public async Task A_server_without_sign_in_needs_no_password_and_forgets_the_old_one()
    {
        var form = Form(username: "");
        form.SmtpFromAddress = "shop@example.com";
        Assert.True((await Service().Save(form)).Success);
        Assert.Equal("", Saved("SmtpPassword"));
        _rows.AddRange(_added);
        Assert.True(Service().Get().IsComplete);
    }

    [Fact]
    public async Task Only_known_kinds_of_email_can_be_switched()
    {
        EmailSendingForm Sending(string enabled, string queued, int perMinute = 30) => new() { WorkerEnabled = true, MaxPerMinute = perMinute, EnabledTypes = [enabled], QueuedTypes = [queued] };
        Assert.False((await Service().SaveSending(Sending("NO_SUCH", "GIFT_CARD"))).Success);
        Assert.False((await Service().SaveSending(Sending("ORDER_CANCELED", "ORDER_PLACED"))).Success);
        Assert.False((await Service().SaveSending(Sending("ORDER_CANCELED", "GIFT_CARD", 0))).Success);
        Assert.Empty(_added);
        Assert.True((await Service().SaveSending(Sending("ORDER_CANCELED", "GIFT_CARD"))).Success);
        Assert.Equal(("GIFT_CARD", "true", "false"),
            (_added.Single(x => x.Id == "Emails.QueuedTypes").Value, _added.Single(x => x.Id == "Emails.Enabled.ORDER_CANCELED").Value, _added.Single(x => x.Id == "Emails.Enabled.ORDER_PLACED").Value));
    }

    [Fact]
    public async Task An_insecure_connection_has_to_be_allowed()
    {
        Assert.False(Service().Get().SmtpAllowInsecure);
        var form = Form();
        form.SmtpAllowInsecure = true;
        Assert.True((await Service().Save(form)).Success);
        // A new row: stores from before have none.
        _added.Single(x => x.Id == "SmtpAllowInsecure" && x.Value == "true");
    }
}
