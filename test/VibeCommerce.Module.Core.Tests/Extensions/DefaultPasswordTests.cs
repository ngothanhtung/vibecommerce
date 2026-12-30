using System.Threading.Tasks;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Events;
using VibeCommerce.Infrastructure.Modules;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Models;
using Xunit;

namespace VibeCommerce.Module.Core.Tests.Extensions;

/// <summary>The seeded administrator's password is public: it only signs in on a development machine.</summary>
[Collection(nameof(GlobalConfiguration))]
public class DefaultPasswordTests
{
    private static async Task<SignInResult> SignIn(string environment, string password)
    {
        var previous = GlobalConfiguration.HostKind;
        GlobalConfiguration.HostKind = ModuleKind.BackOfficeApi;
        try
        {
            var userManager = new Mock<UserManager<User>>(Mock.Of<IUserStore<User>>(), null, null, null, null, null, null, null, null);
            userManager.Setup(x => x.CheckPasswordAsync(It.IsAny<User>(), password)).ReturnsAsync(true);
            var manager = new VibeSignInManager<User>(userManager.Object, Mock.Of<IHttpContextAccessor>(), Mock.Of<IUserClaimsPrincipalFactory<User>>(),
                Options.Create(new IdentityOptions()), NullLogger<SignInManager<User>>.Instance, Mock.Of<IAuthenticationSchemeProvider>(),
                Mock.Of<IUserConfirmation<User>>(), Mock.Of<IDomainEventPublisher>(), new SignInAudience(),
                Mock.Of<IHostEnvironment>(x => x.EnvironmentName == environment));
            return await manager.CheckPasswordSignInAsync(new User { AccountType = AccountType.Staff, IsActive = true }, password, lockoutOnFailure: false);
        }
        finally
        {
            GlobalConfiguration.HostKind = previous;
        }
    }

    [Fact]
    public async Task The_default_password_is_refused_on_a_server()
    {
        Assert.IsType<DefaultPasswordSignInResult>(await SignIn("Production", DefaultAdmin.Password));
        Assert.True((await SignIn("Production", "another-pass-1")).Succeeded);
        Assert.True((await SignIn("Development", DefaultAdmin.Password)).Succeeded);
    }

    [Fact]
    public async Task Staff_cannot_choose_the_default_password()
    {
        var result = await new StaffPasswordValidator().ValidateAsync(null, new User { AccountType = AccountType.Staff }, DefaultAdmin.Password);
        Assert.False(result.Succeeded);
    }
}
