using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Playwright;
using Xunit;
using static Microsoft.Playwright.Assertions;

namespace VibeCommerce.EndToEndTests;

/// <summary>What the tests do in the shop and in the admin, in browsers of their own. Errors in the console fail the test.</summary>
public abstract class BrowserTests(StoreEnvironment store) : IAsyncLifetime
{
    private readonly List<IBrowserContext> _contexts = [];
    private readonly List<string> _errors = [];

    protected StoreEnvironment Store { get; } = store;

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        foreach (var context in _contexts)
        {
            await context.DisposeAsync();
        }

        Assert.True(_errors.Count == 0, "Errors in the console:\n" + string.Join('\n', _errors));
    }

    /// <summary>The test broke the connection itself: the browser reports that as errors.</summary>
    protected void ForgetErrors() => _errors.Clear();

    private async Task<IPage> Open(BrowserNewContextOptions options)
    {
        options.IgnoreHTTPSErrors = true;
        var context = await Store.Browser.NewContextAsync(options);
        context.SetDefaultTimeout(10_000);
        _contexts.Add(context);
        var page = await context.NewPageAsync();
        page.Console += (_, e) =>
        {
            // Opening a conversation that is not one's own asks for it first: the answer 404 is an error to the browser.
            if (e.Type == "error" && !(e.Location.Contains("/api/chat/conversations/") && e.Text.Contains("404")))
            {
                _errors.Add($"{page.Url}: {e.Text} {e.Location}");
            }
        };
        page.PageError += (_, e) => _errors.Add($"{page.Url}: {e}");
        return page;
    }

    protected Task<IPage> Shop(bool phone = false) => Open(phone
        ? new() { ViewportSize = new() { Width = 390, Height = 844 }, IsMobile = true, HasTouch = true, BaseURL = Store.ShopUrl }
        : new() { ViewportSize = new() { Width = 1280, Height = 800 }, BaseURL = Store.ShopUrl });

    /// <summary>The admin app with this staff member signed in, in English.</summary>
    protected async Task<IPage> Admin(Session staff, int width = 1440, int height = 900)
    {
        var page = await Open(new() { ViewportSize = new() { Width = width, Height = height }, BaseURL = Store.AdminUrl });
        await page.Context.AddCookiesAsync(staff.CookiesAt(Store.AdminUrl));
        return page;
    }

    /// <summary>For people who want to look at it: TestResults/screens next to the built tests.</summary>
    protected static Task Picture(IPage page, string name) =>
        page.ScreenshotAsync(new() { Path = Path.Combine(AppContext.BaseDirectory, "TestResults", "screens", name + ".png") });

    // ---------- Shop ----------
    protected static ILocator Panel(IPage page) => page.Locator(".ui-chat-panel");

    protected static ILocator Launcher(IPage page) => page.Locator(".ui-chat-launcher");

    protected static ILocator Bubble(IPage page, long seq) => page.Locator($"[data-seq='{seq}']");

    /// <summary>Opens chat with what the page is about attached, writes and waits until it is saved.</summary>
    protected static async Task<long> Ask(IPage page, string text)
    {
        await page.Locator("[data-chat-ask]").ClickAsync();
        await Expect(page.Locator(".ui-chat-composer .ui-chat-card")).ToBeVisibleAsync();
        await Write(page, text);
        await Expect(Bubble(page, 1)).ToContainTextAsync(text);
        return await ConversationOf(page);
    }

    protected static async Task Write(IPage page, string text)
    {
        await page.Locator(".ui-chat-composer textarea").FillAsync(text);
        await page.Locator(".ui-chat-composer textarea").PressAsync("Enter");
    }

    /// <summary>The newest conversation of whoever is in this browser.</summary>
    protected static Task<long> ConversationOf(IPage page) =>
        page.EvaluateAsync<long>("fetch('/api/chat/conversations').then((r) => r.json()).then((x) => x.items[0].id)");

    /// <summary>The numbers of the messages on screen, from top to bottom.</summary>
    protected static Task<long[]> Shown(IPage page) =>
        page.Locator("[data-seq]").EvaluateAllAsync<long[]>("(rows) => rows.map((x) => Number(x.dataset.seq))");

    protected static async Task ExpectShown(IPage page, long first, long last)
    {
        await Expect(Bubble(page, last)).ToBeAttachedAsync();
        Assert.Equal(Enumerable.Range((int)first, (int)(last - first + 1)).Select(x => (long)x), await Shown(page));
    }

    // ---------- Admin ----------
    protected static ILocator Button(IPage page, string name) => page.GetByRole(AriaRole.Button, new() { Name = name, Exact = true });

    protected static ILocator Reply(IPage page) => page.GetByLabel("Reply to the customer");

    protected static async Task Answer(IPage page, string text)
    {
        await Reply(page).FillAsync(text);
        await Reply(page).PressAsync("Enter");
    }

    protected static async Task Take(IPage page, long conversation)
    {
        await page.GotoAsync($"/conversations/{conversation}?scope=waiting");
        await Button(page, "Take the conversation").ClickAsync();
        await Expect(Reply(page)).ToBeVisibleAsync();
    }
}
