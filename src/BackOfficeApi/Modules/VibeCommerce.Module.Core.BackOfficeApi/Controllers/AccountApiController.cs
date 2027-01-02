using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Configuration;
using QRCoder;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOfficeApi.Filters;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;

namespace VibeCommerce.Module.Core.BackOfficeApi.Controllers;

/// <summary>
/// Sign-in and account security for the back office. The frontend proxy keeps API requests same-origin. The app uses the
/// .Vibe.BackOffice cookie and echoes the XSRF-TOKEN cookie in the X-XSRF-Token header.
/// Only staff accounts (<see cref="AccountType.Staff"/>, active) can sign in: <see cref="VibeSignInManager{TUser}"/> refuses the others
/// with the same answer as a wrong password, so the form does not reveal which emails belong to customers.
/// Accounts with two-step sign-in answer the password step with <c>requiresTwoFactor</c>, then <c>login-2fa</c> takes the code.
/// Every sign-in, failure, password and two-step change goes to the audit log.
/// </summary>
[ApiController]
[NoApiKeys]
[Route("api/account")]
[SkipAuditLog]
[AllowWithoutTwoFactor]
public class AccountApiController(SignInManager<User> signInManager, UserManager<User> userManager, IAntiforgery antiforgery,
    IWorkContext workContext, IConfiguration configuration, IBackOfficeContext backOffice, IAuditLogger auditLogger,
    IStaffAccountEmailService accountEmails) : ControllerBase
{
    public const string XsrfCookieName = "XSRF-TOKEN";

    private const string WrongCredentials = "Wrong email or password.";
    private const string LockedOut = "The account is temporarily locked after too many failed sign-ins. Try again later.";
    private const string DefaultPassword = "This account still uses the default password, so it cannot sign in. Set Admin__InitialPassword on the server and run the migration program again.";
    private const string ExpiredPage = "Your session has expired; reload the page and try again.";

    private readonly SignInManager<User> _signInManager = signInManager;
    private readonly UserManager<User> _userManager = userManager;
    private readonly IAntiforgery _antiforgery = antiforgery;
    private readonly IWorkContext _workContext = workContext;
    private readonly IConfiguration _configuration = configuration;
    private readonly IBackOfficeContext _backOffice = backOffice;
    private readonly IAuditLogger _audit = auditLogger;
    private readonly IStaffAccountEmailService _accountEmails = accountEmails;

    public class TwoFactorNeeded
    {
        public bool RequiresTwoFactor { get; set; }
    }

    public class Session
    {
        public long Id { get; set; }

        public string FullName { get; set; }

        public string Email { get; set; }

        public bool IsAdmin { get; set; }

        /// <summary>Expanded permissions (".manage" includes ".view"); the app hides menus and actions the user lacks.</summary>
        public IEnumerable<string> Permissions { get; set; }

        public bool TwoFactorEnabled { get; set; }

        public bool TwoFactorRequired { get; set; }

        public string CurrencyCulture { get; set; }

        public int CurrencyDecimalPlace { get; set; }

        public string StorefrontUrl { get; set; }

        /// <summary>New database: the app opens the setup wizard for administrators.</summary>
        public bool SetupPending { get; set; }
    }

    public class AccountSecurity
    {
        public string Email { get; set; }

        public bool TwoFactorEnabled { get; set; }

        public int RecoveryCodesLeft { get; set; }

        public bool TwoFactorRequired { get; set; }

        public DateTimeOffset? LastSignedInOn { get; set; }
    }

    public class TwoFactorSetup
    {
        public string SharedKey { get; set; }

        public string AuthenticatorUri { get; set; }

        public string QrCode { get; set; }
    }

    public class NewRecoveryCodesResult
    {
        public System.Collections.Generic.IEnumerable<string> RecoveryCodes { get; set; }
    }

    public class SignedInUser
    {
        public long Id { get; set; }

        public string FullName { get; set; }

        public string Email { get; set; }
    }

    /// <summary>Issues the XSRF-TOKEN cookie for the current (possibly anonymous) user.</summary>
    [HttpGet("antiforgery")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public IActionResult Antiforgery()
    {
        IssueXsrfCookie();
        return NoContent();
    }

    /// <summary>Password step of the sign-in. Accounts with two-step sign-in answer requiresTwoFactor and continue with login-2fa.</summary>
    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(BackOfficeRateLimits.Auth)]
    [ProducesResponseType<SignedInUser>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        // Sign-in is a cookie-setting POST from the browser, so it needs the XSRF token too
        // (the global filter only checks requests that are already authenticated).
        if (!await AntiforgeryValid())
        {
            return BadRequest(new { error = ExpiredPage });
        }

        var user = await _userManager.FindByEmailAsync(request.Email);
        if (user == null)
        {
            await _audit.Log("auth.login-failed", "Unknown email", email: request.Email);
            return Unauthorized(new { error = WrongCredentials });
        }

        var result = await _signInManager.PasswordSignInAsync(user, request.Password, request.RememberMe, lockoutOnFailure: true);
        if (result.RequiresTwoFactor)
        {
            // Identity keeps the account in a short-lived two-factor cookie until the code arrives.
            return Ok(new TwoFactorNeeded { RequiresTwoFactor = true });
        }

        return await SignInAnswer(user, result, "Password");
    }

    /// <summary>Second step: the authenticator app code (or a recovery code) of the account that passed the password step.</summary>
    [HttpPost("login-2fa")]
    [AllowAnonymous]
    [EnableRateLimiting(BackOfficeRateLimits.Auth)]
    [ProducesResponseType<SignedInUser>(StatusCodes.Status200OK)]
    public async Task<IActionResult> LoginTwoFactor([FromBody] TwoFactorLoginRequest request)
    {
        if (!await AntiforgeryValid())
        {
            return BadRequest(new { error = ExpiredPage });
        }

        var user = await _signInManager.GetTwoFactorAuthenticationUserAsync();
        if (user == null)
        {
            return Unauthorized(new { error = "The sign-in has expired; enter your email and password again.", code = "two-factor-expired" });
        }

        var code = new string((request.Code ?? "").Where(c => !char.IsWhiteSpace(c)).ToArray());
        var result = request.UseRecoveryCode
            ? await _signInManager.TwoFactorRecoveryCodeSignInAsync(code)
            : await _signInManager.TwoFactorAuthenticatorSignInAsync(code.Replace("-", ""), request.RememberMe, request.RememberMachine);
        if (!result.Succeeded && !result.IsLockedOut)
        {
            await _audit.Log("auth.two-factor-failed", request.UseRecoveryCode ? "Wrong recovery code" : "Wrong authentication code", user: user);
            return Unauthorized(new { error = request.UseRecoveryCode ? "The recovery code is wrong or has already been used." : "The authentication code is wrong." });
        }

        return await SignInAnswer(user, result, request.UseRecoveryCode ? "Password + recovery code" : "Password + two-step code");
    }

    /// <summary>Signs out and issues an anonymous XSRF token.</summary>
    [HttpPost("logout")]
    [Authorize]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Logout()
    {
        await _audit.Log("auth.logout");
        await _signInManager.SignOutAsync();
        HttpContext.User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity());
        IssueXsrfCookie();
        return NoContent();
    }

    /// <summary>Emails a link to the back office's reset page. Always 202, so the form does not reveal which emails are staff.</summary>
    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting(BackOfficeRateLimits.Auth)]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest request)
    {
        if (!await AntiforgeryValid())
        {
            return BadRequest(new { error = ExpiredPage });
        }

        if (await FindStaff(request.Email) is { } user)
        {
            var sent = user.PasswordHash == null ? await _accountEmails.SendInvite(user) : await _accountEmails.SendPasswordReset(user);
            await _audit.Log("auth.password-reset-requested", sent.Success ? null : sent.Error, user: user);
        }

        return Accepted();
    }

    /// <summary>Sets a new password with the code of a reset or invitation link (also unlocks the account).</summary>
    [HttpPost("reset-password")]
    [AllowAnonymous]
    [EnableRateLimiting(BackOfficeRateLimits.Auth)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request)
    {
        if (!await AntiforgeryValid())
        {
            return BadRequest(new { error = ExpiredPage });
        }

        const string invalidLink = "The password link has expired or is invalid. Request a new one.";
        var user = await FindStaff(request.Email);
        var token = _accountEmails.DecodeCode(request.Code);
        if (user == null || token == null)
        {
            return BadRequest(new { error = invalidLink });
        }

        var result = await _userManager.ResetPasswordAsync(user, token, request.Password);
        if (!result.Succeeded)
        {
            return BadRequest(new { error = result.Errors.Any(x => x.Code == "InvalidToken") ? invalidLink : result.Describe() });
        }

        user.EmailConfirmed = true;
        await _userManager.UpdateAsync(user);
        await _userManager.SetLockoutEndDateAsync(user, null);
        await _userManager.ResetAccessFailedCountAsync(user);
        await _audit.Log("auth.password-reset", user: user);
        return NoContent();
    }

    /// <summary>The signed-in back office user and the display settings the app needs.</summary>
    [HttpGet("/api/admin-shell/me")]
    [Authorize]
    [ProducesResponseType<Session>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Me()
    {
        var user = await _workContext.GetCurrentUser();
        return Ok(new Session
        {
            Id = user.Id,
            FullName = user.FullName,
            Email = user.Email,
            IsAdmin = _backOffice.IsAdministrator,
            Permissions = (await _backOffice.GetPermissions()).Order(),
            TwoFactorEnabled = user.TwoFactorEnabled,
            TwoFactorRequired = SecuritySettings.Read(_configuration).RequireStaffTwoFactor,
            CurrencyCulture = _configuration["Global.CurrencyCulture"] ?? "en-US",
            CurrencyDecimalPlace = int.TryParse(_configuration["Global.CurrencyDecimalPlace"], out var places) ? places : 2,
            StorefrontUrl = _configuration["FrontStore:BaseUrl"] ?? "/",
            SetupPending = _backOffice.IsAdministrator && FirstRunSetup.IsPending(_configuration)
        });
    }

    /// <summary>Account security page: two-step sign-in state.</summary>
    [HttpGet("security")]
    [Authorize]
    [ProducesResponseType<AccountSecurity>(StatusCodes.Status200OK)]
    public async Task<IActionResult> Security()
    {
        var user = await _userManager.GetUserAsync(User);
        return Ok(new AccountSecurity
        {
            Email = user.Email,
            TwoFactorEnabled = user.TwoFactorEnabled,
            RecoveryCodesLeft = user.TwoFactorEnabled ? await _userManager.CountRecoveryCodesAsync(user) : 0,
            TwoFactorRequired = SecuritySettings.Read(_configuration).RequireStaffTwoFactor,
            LastSignedInOn = user.LastSignedInOn
        });
    }

    /// <summary>Changes the password of the signed-in account and signs out its other sessions.</summary>
    [HttpPost("password")]
    [Authorize]
    [EnableRateLimiting(BackOfficeRateLimits.Auth)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
    {
        var user = await _userManager.GetUserAsync(User);
        var result = await _userManager.ChangePasswordAsync(user, request.CurrentPassword ?? "", request.NewPassword ?? "");
        if (!result.Succeeded)
        {
            return BadRequest(new { error = result.Errors.Any(x => x.Code == "PasswordMismatch") ? "The current password is wrong." : result.Describe() });
        }

        // The new security stamp signs out the other sessions; this one gets a fresh cookie.
        await _signInManager.RefreshSignInAsync(user);
        await _audit.Log("auth.password-changed", user: user);
        return NoContent();
    }

    /// <summary>Starts two-step sign-in: the authenticator key, its otpauth URI and a QR code (PNG data URL) to scan.</summary>
    [HttpPost("two-factor/setup")]
    [Authorize]
    [ProducesResponseType<TwoFactorSetup>(StatusCodes.Status200OK)]
    public async Task<IActionResult> SetupTwoFactor()
    {
        var user = await _userManager.GetUserAsync(User);
        if (user.TwoFactorEnabled)
        {
            return BadRequest(new { error = "Two-step sign-in is already on." });
        }

        var key = await _userManager.GetAuthenticatorKeyAsync(user);
        if (string.IsNullOrEmpty(key))
        {
            await _userManager.ResetAuthenticatorKeyAsync(user);
            // Resetting the key renews the security stamp: keep this session.
            await _signInManager.RefreshSignInAsync(user);
            key = await _userManager.GetAuthenticatorKeyAsync(user);
        }

        var issuer = _configuration["BackOffice:TwoFactorIssuer"] is { Length: > 0 } configured ? configured : "VibeCommerce";
        var uri = $"otpauth://totp/{Uri.EscapeDataString(issuer)}:{Uri.EscapeDataString(user.Email)}?secret={key}&issuer={Uri.EscapeDataString(issuer)}&digits=6";
        return Ok(new TwoFactorSetup { SharedKey = FormatKey(key), AuthenticatorUri = uri, QrCode = QrPng(uri) });
    }

    /// <summary>Checks a code from the app, turns two-step sign-in on and returns the recovery codes (shown once).</summary>
    [HttpPost("two-factor/enable")]
    [Authorize]
    [EnableRateLimiting(BackOfficeRateLimits.Auth)]
    [ProducesResponseType<NewRecoveryCodesResult>(StatusCodes.Status200OK)]
    public async Task<IActionResult> EnableTwoFactor([FromBody] TwoFactorCodeRequest request)
    {
        var user = await _userManager.GetUserAsync(User);
        var code = new string((request.Code ?? "").Where(char.IsDigit).ToArray());
        if (!await _userManager.VerifyTwoFactorTokenAsync(user, _userManager.Options.Tokens.AuthenticatorTokenProvider, code))
        {
            return BadRequest(new { error = "The authentication code is wrong. Check the time on your phone and try again." });
        }

        await _userManager.SetTwoFactorEnabledAsync(user, true);
        var recoveryCodes = await _userManager.GenerateNewTwoFactorRecoveryCodesAsync(user, 10);
        await _signInManager.RefreshSignInAsync(user);
        await _audit.Log("auth.two-factor-enabled", user: user);
        return Ok(new NewRecoveryCodesResult { RecoveryCodes = recoveryCodes });
    }

    /// <summary>Turns two-step sign-in off (password required; refused while the store requires it).</summary>
    [HttpPost("two-factor/disable")]
    [Authorize]
    [EnableRateLimiting(BackOfficeRateLimits.Auth)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> DisableTwoFactor([FromBody] PasswordConfirmRequest request)
    {
        if (SecuritySettings.Read(_configuration).RequireStaffTwoFactor)
        {
            return BadRequest(new { error = "The store requires two-step sign-in, so it cannot be turned off." });
        }

        var user = await _userManager.GetUserAsync(User);
        if (!await _userManager.CheckPasswordAsync(user, request.Password ?? ""))
        {
            return BadRequest(new { error = "Wrong password." });
        }

        await _userManager.SetTwoFactorEnabledAsync(user, false);
        await _userManager.ResetAuthenticatorKeyAsync(user);
        await _signInManager.ForgetTwoFactorClientAsync();
        await _signInManager.RefreshSignInAsync(user);
        await _audit.Log("auth.two-factor-disabled", user: user);
        return NoContent();
    }

    /// <summary>New recovery codes (the old ones stop working).</summary>
    [HttpPost("two-factor/recovery-codes")]
    [Authorize]
    [EnableRateLimiting(BackOfficeRateLimits.Auth)]
    [ProducesResponseType<NewRecoveryCodesResult>(StatusCodes.Status200OK)]
    public async Task<IActionResult> NewRecoveryCodes([FromBody] PasswordConfirmRequest request)
    {
        var user = await _userManager.GetUserAsync(User);
        if (!user.TwoFactorEnabled)
        {
            return BadRequest(new { error = "Two-step sign-in is off." });
        }

        if (!await _userManager.CheckPasswordAsync(user, request.Password ?? ""))
        {
            return BadRequest(new { error = "Wrong password." });
        }

        var recoveryCodes = await _userManager.GenerateNewTwoFactorRecoveryCodesAsync(user, 10);
        await _audit.Log("auth.recovery-codes-renewed", user: user);
        return Ok(new NewRecoveryCodesResult { RecoveryCodes = recoveryCodes });
    }

    private async Task<IActionResult> SignInAnswer(User user, Microsoft.AspNetCore.Identity.SignInResult result, string method)
    {
        if (result.IsLockedOut)
        {
            await _audit.Log("auth.locked-out", user: user);
            return StatusCode(StatusCodes.Status423Locked, new { error = LockedOut });
        }

        if (result is DefaultPasswordSignInResult)
        {
            await _audit.Log("auth.login-failed", "Default password, refused", user: user);
            return Unauthorized(new { error = DefaultPassword, code = "default-password" });
        }

        if (!result.Succeeded)
        {
            await _audit.Log("auth.login-failed", result.IsNotAllowed ? "Account may not sign in to the back office" : "Wrong password", user: user);
            return Unauthorized(new { error = WrongCredentials });
        }

        await _audit.Log("auth.login", method, user: user);
        // Antiforgery tokens are bound to the user, so issue a new one for the signed-in user.
        HttpContext.User = await _signInManager.CreateUserPrincipalAsync(user);
        IssueXsrfCookie();
        return Ok(new SignedInUser { Id = user.Id, FullName = user.FullName, Email = user.Email });
    }

    private async Task<bool> AntiforgeryValid()
    {
        try
        {
            await _antiforgery.ValidateRequestAsync(HttpContext);
            return true;
        }
        catch (AntiforgeryValidationException)
        {
            return false;
        }
    }

    private async Task<User> FindStaff(string email)
    {
        var user = string.IsNullOrWhiteSpace(email) ? null : await _userManager.FindByEmailAsync(email.Trim());
        return user is { AccountType: AccountType.Staff, IsActive: true, IsDeleted: false } ? user : null;
    }

    private void IssueXsrfCookie()
    {
        var tokens = _antiforgery.GetAndStoreTokens(HttpContext);
        Response.Cookies.Append(XsrfCookieName, tokens.RequestToken,
            new CookieOptions { HttpOnly = false, IsEssential = true, Secure = true, SameSite = SameSiteMode.Strict });
    }

    private static string FormatKey(string key)
    {
        var result = new StringBuilder();
        for (var i = 0; i < key.Length; i += 4)
        {
            result.Append(key.AsSpan(i, Math.Min(4, key.Length - i))).Append(' ');
        }

        return result.ToString().TrimEnd().ToLowerInvariant();
    }

    private static string QrPng(string text)
    {
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(text, QRCodeGenerator.ECCLevel.M);
        return "data:image/png;base64," + Convert.ToBase64String(new PngByteQRCode(data).GetGraphic(6));
    }

    public class LoginRequest
    {
        [Required, EmailAddress]
        public string Email { get; set; }

        [Required]
        public string Password { get; set; }

        public bool RememberMe { get; set; }
    }

    public class TwoFactorLoginRequest
    {
        [Required]
        public string Code { get; set; }

        /// <summary>Same as the password step: a persistent cookie.</summary>
        public bool RememberMe { get; set; }

        /// <summary>Skip the code on this browser for a while (Identity's two-factor remember cookie).</summary>
        public bool RememberMachine { get; set; }

        public bool UseRecoveryCode { get; set; }
    }

    public class ForgotPasswordRequest
    {
        [Required, EmailAddress]
        public string Email { get; set; }
    }

    public class ResetPasswordRequest
    {
        [Required, EmailAddress]
        public string Email { get; set; }

        [Required]
        public string Code { get; set; }

        [Required]
        public string Password { get; set; }
    }

    public class ChangePasswordRequest
    {
        [Required]
        public string CurrentPassword { get; set; }

        [Required]
        public string NewPassword { get; set; }
    }

    public class TwoFactorCodeRequest
    {
        [Required]
        public string Code { get; set; }
    }

    public class PasswordConfirmRequest
    {
        [Required]
        public string Password { get; set; }
    }
}
