using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.Playwright;
using Xunit;
using static Microsoft.Playwright.Assertions;

namespace VibeCommerce.EndToEndTests;

/// <summary>A shopper in the storefront and staff in the admin, in front of each other.</summary>
[Collection(StoreCollection.Name)]
public class ChatJourneyTests(StoreEnvironment store) : BrowserTests(store)
{
    private const string Product = "/broccoli";

    /// <summary>T16, T19 and the screens of T08 and T10: asked, taken, answered, noted, handed over, closed and opened again.</summary>
    [Fact]
    public async Task A_question_is_answered_live_handed_over_and_closed()
    {
        var (an, binh, lead) = (await Store.Agent("An"), await Store.Agent("Binh"), await Store.Staff("Lead", "support.manage"));
        var shopper = await Shop();
        await shopper.GotoAsync(Product);
        var id = await Ask(shopper, "Is it still fresh?");

        var desk = await Admin(an);
        await desk.GotoAsync("/conversations");
        var inbox = desk.GetByLabel("Inbox", new() { Exact = true });
        await inbox.GetByText("Waiting", new() { Exact = false }).First.ClickAsync();
        await Expect(inbox.GetByText($"Conversation #{id}")).ToBeVisibleAsync();
        await Expect(desk.GetByText("Is it still fresh?")).ToHaveCountAsync(0);
        await inbox.GetByText($"Conversation #{id}").ClickAsync();
        await Button(desk, "Take the conversation").ClickAsync();
        await Expect(Bubble(desk, 1)).ToContainTextAsync("Is it still fresh?");
        await Expect(Bubble(desk, 1).Locator("a")).ToHaveAttributeAsync("href", Store.ShopUrl + Product);
        // The same conversation in a second tab.
        var secondTab = await desk.Context.NewPageAsync();
        await secondTab.GotoAsync($"/conversations/{id}?scope=mine");
        await Expect(Bubble(secondTab, 1)).ToBeVisibleAsync();

        // Nobody reloads anything from here on.
        await Reply(desk).FillAsync("Picked this morning");
        await Expect(shopper.Locator(".ui-chat-typing")).ToBeVisibleAsync();
        await Reply(desk).PressAsync("Enter");
        await Expect(Bubble(shopper, 2)).ToContainTextAsync("Picked this morning");
        await Expect(Bubble(desk, 2)).ToContainTextAsync("Seen");
        await Expect(Panel(shopper).Locator(".ui-chat-heading")).ToContainTextAsync("An is helping you.");

        // Closed panel: a number on the button.
        await shopper.Keyboard.PressAsync("Escape");
        await Expect(Panel(shopper)).ToBeHiddenAsync();
        await Expect(Launcher(shopper)).ToBeFocusedAsync();
        await Answer(desk, "Shall I keep one?");
        await Expect(Launcher(shopper).Locator(".ui-chat-count")).ToHaveTextAsync("1");
        await Expect(Bubble(desk, 3)).ToContainTextAsync("Sent");
        await Launcher(shopper).ClickAsync();
        await Expect(Bubble(shopper, 3)).ToBeVisibleAsync();
        await Expect(Bubble(desk, 3)).ToContainTextAsync("Seen");

        // A note, then a draft that must not go along.
        await desk.GetByRole(AriaRole.Tab, new() { Name = "Internal notes" }).ClickAsync();
        await desk.GetByRole(AriaRole.Textbox).FillAsync("Knows the owner");
        await desk.GetByRole(AriaRole.Textbox).PressAsync("Enter");
        await Expect(desk.Locator("li").GetByText("Knows the owner")).ToBeVisibleAsync();
        await desk.GetByRole(AriaRole.Tab, new() { Name = "Messages" }).ClickAsync();
        await Reply(desk).FillAsync("Never sent");
        await Picture(desk, "admin-conversation");
        await Button(desk, "Hand over").ClickAsync();
        var dialog = desk.GetByRole(AriaRole.Dialog);
        await dialog.Locator("#chat-agent").ClickAsync();
        await desk.GetByRole(AriaRole.Option, new() { Name = "Binh" }).ClickAsync();
        await dialog.Locator("#chat-reason").FillAsync("End of shift");
        await dialog.GetByRole(AriaRole.Button, new() { Name = "Hand over", Exact = true }).ClickAsync();
        foreach (var tab in new[] { desk, secondTab })
        {
            await Expect(tab.GetByText($"Conversation #{id} is no longer yours to handle.")).ToBeVisibleAsync();
            await Expect(tab.Locator("[data-seq]")).ToHaveCountAsync(0);
        }

        var next = await Admin(binh);
        await next.GotoAsync($"/conversations/{id}?scope=mine");
        await Expect(Bubble(next, 3)).ToBeVisibleAsync();
        await Expect(Reply(next)).ToHaveValueAsync("");
        await next.GetByRole(AriaRole.Tab, new() { Name = "Internal notes" }).ClickAsync();
        await Expect(next.Locator("li").GetByText("Knows the owner")).ToBeVisibleAsync();
        await next.GetByRole(AriaRole.Tab, new() { Name = "Messages" }).ClickAsync();
        await Write(shopper, "Yes please");
        await Expect(Bubble(next, 4)).ToContainTextAsync("Yes please");
        Assert.DoesNotContain("Yes please", await desk.ContentAsync());
        Assert.DoesNotContain("Yes please", await secondTab.ContentAsync());

        await Button(next, "Resolve").ClickAsync();
        await Button(next, "Close the conversation").ClickAsync();
        await Expect(Panel(shopper).GetByText("This conversation is closed.")).ToBeVisibleAsync();
        await Expect(shopper.Locator(".ui-chat-composer")).ToBeHiddenAsync();
        Assert.DoesNotContain("Knows the owner", await shopper.ContentAsync());

        var manager = await Admin(lead);
        await manager.GotoAsync($"/conversations/{id}?scope=all");
        await Button(manager, "Reopen").ClickAsync();
        await Expect(shopper.Locator(".ui-chat-composer")).ToBeVisibleAsync();
    }

    public static TheoryData<string, string, string> Themes => new()
    {
        { "GreenStore", "vi", "vi-VN" }, { "FashionStore", "ja", "ja-JP" }, { "BeautyStore", "ko", "ko-KR" }, { "HomeStore", "vi", "vi-VN" }, { "ElectroStore", "ja", "ja-JP" }, { "Vibe", "", "" }
    };

    /// <summary>T16: every theme, each in another language, on a desktop and on a phone.</summary>
    [Theory]
    [MemberData(nameof(Themes))]
    public async Task The_widget_fits_the_theme(string theme, string language, string culture)
    {
        var translations = culture == "" ? [] : JsonSerializer.Deserialize<Dictionary<string, string>>(
            await File.ReadAllTextAsync(Path.Combine(StoreEnvironment.Root, "src/Core/Modules/VibeCommerce.Module.Localization/Resources", culture + ".json")));
        string Text(string key) => translations.GetValueOrDefault(key, key);

        foreach (var phone in new[] { false, true })
        {
            var page = await Shop(phone);
            await page.GotoAsync("/?previewTheme=" + theme);
            await page.GotoAsync((language == "" ? "" : "/" + language) + Product);
            await Expect(page.Locator($"link[href*='VibeCommerce.Theme.{theme}/site']").First).ToBeAttachedAsync();
            await Expect(Launcher(page)).ToHaveAttributeAsync("aria-label", Text("Open chat"));
            await Expect(page.Locator("[data-chat-ask]")).ToHaveTextAsync(Text("Ask about this product"));

            // Wherever the page is scrolled to, a button to buy with can be clicked.
            var buy = page.Locator(".btn-add-cart").First;
            await buy.ScrollIntoViewIfNeededAsync();
            await Expect(Launcher(page)).ToBeAttachedAsync();
            await page.WaitForTimeoutAsync(300);
            Assert.True(await buy.EvaluateAsync<bool>("(x) => { const b = x.getBoundingClientRect(); return [0.1, 0.5, 0.9].every((p) => x.contains(document.elementFromPoint(b.left + b.width * p, b.top + b.height / 2))); }"),
                "Something covers the button to buy with.");

            await Ask(page, "Xin chào " + theme);
            await Expect(Panel(page).GetByRole(AriaRole.Heading, new() { Name = Text("Chat with us"), Exact = true })).ToBeVisibleAsync();
            await Expect(Panel(page).Locator(".ui-chat-heading p")).ToHaveTextAsync(Text("We have your message and will answer as soon as we can."));
            await Expect(Panel(page).Locator("textarea")).ToHaveAttributeAsync("placeholder", Text("Write a message…"));
            await Expect(Bubble(page, 1)).ToContainTextAsync(Text("Sent"));
            var colour = await Launcher(page).EvaluateAsync<string>("(x) => getComputedStyle(x).backgroundColor");
            var send = Panel(page).Locator("button[type=submit]");
            await Expect(send).ToHaveCSSAsync("background-color", colour);
            Assert.True((await send.BoundingBoxAsync()).Height >= 40, "The button to send with is too small to hit.");
            await Picture(page, $"{theme}-{(phone ? "phone" : "desktop")}");

            var size = page.ViewportSize;
            var box = await Panel(page).BoundingBoxAsync();
            Assert.True(box.X >= 0 && box.Y >= 0 && box.X + box.Width <= size.Width + 1 && box.Y + box.Height <= size.Height + 1, "The panel leaves the screen.");
            Assert.True(!phone || (box.Width >= size.Width - 1 && box.Height >= size.Height - 1), "On a phone the panel fills the screen.");
            Assert.True(await page.EvaluateAsync<bool>("document.documentElement.scrollWidth <= window.innerWidth"), "The page scrolls sideways.");

            await page.Keyboard.PressAsync("Escape");
            await Expect(Panel(page)).ToBeHiddenAsync();
        }
    }

    /// <summary>T16: the inbox and the conversation take turns on a narrow screen.</summary>
    [Fact]
    public async Task Staff_can_answer_on_a_phone()
    {
        var shopper = Store.NewShopper();
        var id = await shopper.StartChat("From the road");
        var page = await Admin(await Store.Agent("An"), 390, 844);
        await page.GotoAsync("/conversations?scope=waiting");
        await page.GetByText($"Conversation #{id}").ClickAsync();
        await Expect(page.GetByLabel("Inbox", new() { Exact = true })).ToBeHiddenAsync();
        await Button(page, "Take the conversation").ClickAsync();
        await Answer(page, "On my way");
        await Expect(Bubble(page, 2)).ToContainTextAsync("On my way");
        await Picture(page, "admin-phone");
        Assert.True(await page.EvaluateAsync<bool>("document.documentElement.scrollWidth <= window.innerWidth"), "The page scrolls sideways.");
        await page.GetByLabel("Back to the inbox").ClickAsync();
        await Expect(page.GetByLabel("Inbox", new() { Exact = true })).ToContainTextAsync($"Guest #{id}");
    }

    /// <summary>T07: more than a page of messages is missed on both sides, and more arrive while they are being loaded.</summary>
    [Fact]
    public async Task What_was_missed_while_offline_is_loaded_in_order()
    {
        var an = await Store.Agent("An");
        var shopper = await Shop();
        var line = await Cut(shopper);
        await shopper.GotoAsync(Product);
        var id = await Ask(shopper, "One");
        var desk = await Admin(an);
        var deskLine = await Cut(desk);
        await Take(desk, id);
        await an.Say(id, "Two");
        await ExpectShown(shopper, 1, 2);
        await ExpectShown(desk, 1, 2);

        line.Break();
        deskLine.Break();
        for (var i = 3; i <= 122; i++)
        {
            await an.Say(id, "Missed " + i);
        }

        // Written without a connection: kept, and sent again by hand with the same id.
        await Write(shopper, "Offline");
        await Expect(shopper.Locator(".ui-chat-row.is-failed")).ToContainTextAsync("Offline");
        await ExpectShownCount(shopper, 2);

        // While the first page of what was missed is on its way, somebody writes again.
        line.BeforeNextAnswer = () => an.Say(id, "In between");
        deskLine.Repair();
        line.Repair();
        await ExpectShown(shopper, 1, 123);
        await ExpectShown(desk, 1, 123);

        await shopper.Locator(".ui-chat-row.is-failed button").First.ClickAsync();
        await ExpectShown(shopper, 1, 124);
        await Expect(shopper.Locator(".ui-chat-row.is-failed")).ToHaveCountAsync(0);
        await ExpectShown(desk, 1, 124);

        // Opened anew: the newest page first, older ones by scrolling up, without losing the place.
        await shopper.ReloadAsync();
        await Expect(Bubble(shopper, 124)).ToBeVisibleAsync();
        await ExpectShown(shopper, 95, 124);
        await shopper.Locator(".ui-chat-log").EvaluateAsync("(x) => { x.scrollTop = 0; }");
        await Expect(Bubble(shopper, 65)).ToBeAttachedAsync();
        await ExpectShown(shopper, 65, 124);
        await Expect(Bubble(shopper, 95)).ToBeInViewportAsync();

        // New ones do not pull the reader down.
        await an.Say(id, "Read me later");
        await Expect(shopper.Locator(".ui-chat-newer")).ToBeVisibleAsync();
        await Expect(Bubble(shopper, 95)).ToBeInViewportAsync();
        await shopper.Locator(".ui-chat-newer").ClickAsync();
        await Expect(Bubble(shopper, 125)).ToBeInViewportAsync();
        ForgetErrors();
    }

    /// <summary>T14: the connection on which the hosts hear of each other breaks. What was said is there after they are back.</summary>
    [Fact]
    public async Task Screens_recover_when_the_hosts_lose_the_database_connection()
    {
        var an = await Store.Agent("An");
        var shopper = await Shop();
        await shopper.GotoAsync(Product);
        var id = await Ask(shopper, "Anybody?");
        var desk = await Admin(an);
        await Take(desk, id);

        Assert.Equal(2L, await Store.Scalar<long>("select count(pg_terminate_backend(pid)) from pg_stat_activity where application_name = 'vibecommerce-chat'"));
        await an.Say(id, "Here I am");
        await Expect(Bubble(shopper, 2)).ToContainTextAsync("Here I am", new() { Timeout = 20_000 });
        await Expect(Bubble(desk, 2)).ToBeVisibleAsync(new() { Timeout = 20_000 });
        await Write(shopper, "Good");
        await Expect(Bubble(desk, 3)).ToContainTextAsync("Good");
    }

    /// <summary>T15: what people write is text, on every screen that shows it, and never in a log.</summary>
    [Fact]
    public async Task Markup_is_shown_as_text()
    {
        const string attack = "<img src=x onerror=\"window.hacked=1\"><script>window.hacked=1</script> 5582917";
        var an = await Store.Agent("An");
        var shopper = await Shop();
        await shopper.GotoAsync(Product);
        var id = await Ask(shopper, attack);
        var desk = await Admin(an);
        await Take(desk, id);
        await Answer(desk, attack);
        await Expect(Bubble(shopper, 2)).ToContainTextAsync(attack);
        await Expect(Bubble(desk, 2)).ToContainTextAsync(attack);
        await desk.GetByRole(AriaRole.Tab, new() { Name = "Internal notes" }).ClickAsync();
        await desk.GetByRole(AriaRole.Textbox).FillAsync(attack);
        await desk.GetByRole(AriaRole.Textbox).PressAsync("Enter");
        await Expect(desk.Locator("li").GetByText(attack)).ToBeVisibleAsync();
        await Expect(desk.GetByLabel("Inbox", new() { Exact = true }).GetByText("5582917")).ToBeVisibleAsync();
        await Panel(shopper).GetByRole(AriaRole.Button, new() { Name = "Your conversations" }).ClickAsync();
        await Expect(shopper.Locator(".ui-chat-item-preview").First).ToContainTextAsync(attack);

        foreach (var page in new[] { shopper, desk })
        {
            Assert.True(await page.EvaluateAsync<bool>("window.hacked === undefined && !document.querySelector('img[src=\"x\"]')"));
        }

        // Too long is refused, and so is nothing at all.
        foreach (var text in new[] { new string('x', 4001), "   " })
        {
            Assert.Equal("chat-invalid-message", (await an.Post($"/api/chat/conversations/{id}/messages", Session.Text(text))).Code);
        }

        Assert.DoesNotContain("5582917", Store.Log);
    }

    /// <summary>T17, with the order question of T11 and T16: without chat the shop works as before; turned on again it is back.</summary>
    [Fact]
    public async Task Turned_off_chat_disappears_and_the_shop_goes_on()
    {
        var guest = await Shop();
        await guest.GotoAsync(Product);
        var id = await Ask(guest, "Still there?");
        var stranger = Store.NewShopper();
        await stranger.StartChat("Connected");
        await using var hub = await stranger.Connect();
        var closed = new TaskCompletionSource();
        hub.Closed += _ =>
        {
            closed.TrySetResult();
            return Task.CompletedTask;
        };
        var desk = await Admin(await Store.Agent("An"));
        await desk.GotoAsync("/conversations");

        var email = $"buyer{Guid.NewGuid():N}@example.test";
        var buyer = await Shop();
        string order;
        await Store.TurnChat(false);
        try
        {
            await closed.Task.WaitAsync(TimeSpan.FromSeconds(10));
            await Expect(Panel(guest)).ToBeHiddenAsync();
            await Expect(Launcher(guest)).ToBeHiddenAsync();
            await Expect(guest.Locator("[data-chat-ask]")).ToBeHiddenAsync();
            await Expect(desk.GetByText("Live chat is turned off.").First).ToBeVisibleAsync(new() { Timeout = 40_000 });
            Assert.Equal("chat-disabled", (await stranger.Get("/api/chat/conversations")).Code);
            Assert.Equal(System.Net.HttpStatusCode.Forbidden, await stranger.RefusedBy());
            // Refused calls are errors in the console, and the admin keeps asking whether chat is back.
            await desk.CloseAsync();
            ForgetErrors();

            await buyer.GotoAsync("/register");
            await buyer.Locator("#Email").FillAsync(email);
            await buyer.Locator("#FullName").FillAsync("Mai Buyer");
            await buyer.Locator("#Password").FillAsync(StoreEnvironment.Password);
            await buyer.Locator("#ConfirmPassword").FillAsync(StoreEnvironment.Password);
            await buyer.Locator("#ConfirmPassword").PressAsync("Enter");
            await buyer.WaitForURLAsync((url) => !url.Contains("/register"));
            order = await Buy(buyer);
            await Expect(buyer.Locator("#chat-data, [data-chat-ask]")).ToHaveCountAsync(0);

            // Signed out and in again.
            await buyer.Context.ClearCookiesAsync();
            await buyer.GotoAsync("/login?returnUrl=" + Uri.EscapeDataString(order));
            await buyer.Locator("#Email").FillAsync(email);
            await buyer.Locator("#Password").FillAsync(StoreEnvironment.Password);
            await buyer.Locator("#Password").PressAsync("Enter");
            await buyer.WaitForURLAsync("**" + order);
        }
        finally
        {
            await Store.TurnChat(true);
        }

        await buyer.ReloadAsync();
        var asked = await Ask(buyer, "Where is my order?");
        var an = await Admin(await Store.Agent("An"));
        await Take(an, asked);
        await Expect(Bubble(an, 1).Locator("a")).ToHaveAttributeAsync("href", "/orders/" + order.Split('/')[^1]);
        await Expect(an.GetByLabel("Conversation", new() { Exact = true })).ToContainTextAsync("Mai Buyer");
        await Picture(an, "admin-order-question");

        // Somebody else's order cannot be asked about, by a guest least of all.
        var refused = await stranger.Post("/api/chat/conversations",
            new { clientRequestId = Guid.NewGuid(), firstMessage = new { clientMessageId = Guid.NewGuid(), type = 3, text = "Mine?", referenceId = long.Parse(order.Split('/')[^1]) } });
        Assert.Equal("chat-card-unavailable", refused.Code);

        // What the guest wrote before is still there.
        await guest.ReloadAsync();
        await Launcher(guest).ClickAsync();
        await Expect(Bubble(guest, 1)).ToContainTextAsync("Still there?");
        Assert.Equal(id, await ConversationOf(guest));
    }

    /// <summary>T01: conversations with product cards do not keep the sample data from being loaded again, and survive it.</summary>
    [Fact]
    public async Task Sample_data_can_be_loaded_again_with_conversations_in_the_store()
    {
        var shopper = await Shop();
        await shopper.GotoAsync(Product);
        var id = await Ask(shopper, "Before the reset");
        await Store.LoadSampleData();
        await shopper.ReloadAsync();
        await Expect(Bubble(shopper, 1)).ToContainTextAsync("Before the reset");
        await Take(await Admin(await Store.Agent("An")), id);
    }

    /// <summary>A guest or customer buys the product, paying on delivery; returns the path of the order.</summary>
    private static async Task<string> Buy(IPage page)
    {
        await page.GotoAsync(Product);
        await page.Locator(".btn-add-cart").First.ClickAsync();
        await Expect(page.Locator("#shopModal")).ToBeVisibleAsync();
        await page.GotoAsync("/cart");
        await page.Locator("form[action*='heckout'] .btn-order").First.ClickAsync();
        await page.WaitForURLAsync("**/shipping");
        await page.Locator("#NewAddressForm_ContactName").FillAsync("Mai Buyer");
        await page.Locator("#NewAddressForm_CountryId").SelectOptionAsync("VN");
        await page.Locator("#NewAddressForm_StateOrProvinceId option[value='1']").WaitForAsync(new() { State = WaitForSelectorState.Attached });
        await page.Locator("#NewAddressForm_StateOrProvinceId").SelectOptionAsync("1");
        await page.Locator("#NewAddressForm_DistrictId option:nth-child(2)").WaitForAsync(new() { State = WaitForSelectorState.Attached });
        await page.Locator("#NewAddressForm_DistrictId").SelectOptionAsync(new SelectOptionValue { Index = 1 });
        await page.Locator("#NewAddressForm_AddressLine1").FillAsync("1 Test Street");
        await page.Locator("#NewAddressForm_Phone").FillAsync("0900000001");
        await page.Locator("input[name=ShippingMethod]").First.CheckAsync();
        await page.Locator("#checkout-delivery-address .btn-order").ClickAsync();
        await page.WaitForURLAsync("**/payment");
        await page.Locator("form[action*='CoD' i] .btn-order").ClickAsync();
        await page.WaitForURLAsync("**/checkout/success**");
        await page.GotoAsync("/user/orders");
        var link = page.Locator("a[href*='/user/orders/']").First;
        return OrderPath().Match(await link.GetAttributeAsync("href")).Value;
    }

    private static Regex OrderPath() => new(@"/user/orders/\d+");

    private static async Task ExpectShownCount(IPage page, int count) => Assert.Equal(count, (await Shown(page)).Length);

    /// <summary>The network of a page, for chat only: it can break and be repaired.</summary>
    private sealed class Line
    {
        private readonly List<IWebSocketRoute> _open = [];

        public bool Broken { get; private set; }

        /// <summary>Runs once, after the host has answered the next request for messages and before the page gets the answer.</summary>
        public Func<Task> BeforeNextAnswer { get; set; }

        public void Connect(IWebSocketRoute socket)
        {
            if (Broken)
            {
                _ = socket.CloseAsync();
                return;
            }

            socket.ConnectToServer();
            _open.Add(socket);
        }

        public void Break()
        {
            Broken = true;
            _open.ForEach((x) => _ = x.CloseAsync());
            _open.Clear();
        }

        public void Repair() => Broken = false;

        public async Task Pass(IRoute route)
        {
            if (Broken)
            {
                await route.AbortAsync();
            }
            else if (BeforeNextAnswer is { } action && route.Request.Url.Contains("afterSeq"))
            {
                BeforeNextAnswer = null;
                var answer = await route.FetchAsync();
                await action();
                await Task.Delay(300);
                await route.FulfillAsync(new() { Response = answer });
            }
            else
            {
                await route.ContinueAsync();
            }
        }
    }

    private static async Task<Line> Cut(IPage page)
    {
        var line = new Line();
        await page.RouteAsync("**/api/chat/**", line.Pass);
        await page.RouteWebSocketAsync("**/api/chat/hub", line.Connect);
        return line;
    }
}
