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
    public async Task The_user_name_must_be_an_email_address()
    {
        Assert.False((await Service().Save(Form(username: "apikey", password: "x"))).Success);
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
