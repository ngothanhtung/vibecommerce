using System;
using System.Linq;
using System.Net;
using System.Threading.Tasks;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using System.Text.Json;
using Xunit;

namespace VibeCommerce.EndToEndTests;

/// <summary>Who gets into a conversation, over HTTP and over the live connection of both hosts.</summary>
[Collection(StoreCollection.Name)]
public class ChatAccessTests(StoreEnvironment store)
{
    private const string Secret = "Chỉ dành cho cửa hàng 7391";

    private readonly StoreEnvironment _store = store;

    /// <summary>T09 in the shop.</summary>
    [Fact]
    public async Task Nobody_else_in_the_shop_reaches_a_conversation()
    {
        var owner = _store.NewShopper();
        var id = await owner.StartChat(Secret);

        var stranger = _store.NewShopper();
        await stranger.StartChat("Của người khác");
        await ExpectNothing(stranger, id, HttpStatusCode.NotFound);
        await using (var hub = await stranger.Connect())
        {
            await ExpectRefusals(hub, id);
        }

        // Somebody who never wrote has no identity to connect with.
        Assert.Equal(HttpStatusCode.Unauthorized, await _store.NewShopper().RefusedBy());

        foreach (var portal in new[] { await Seller(), await Shipper() })
        {
            await ExpectNothing(portal, id, HttpStatusCode.Forbidden);
            Assert.Equal(HttpStatusCode.Forbidden, (await portal.Get("/api/chat/summary")).Status);
            Assert.Equal(HttpStatusCode.Forbidden, await portal.RefusedBy());
        }

        // Nothing any of them tried left a trace.
        Assert.Equal(1L, (long)(await owner.Get($"/api/chat/conversations/{id}")).Ok()["lastSeq"]);
    }

    /// <summary>T09 in the back office.</summary>
    [Fact]
    public async Task Staff_reach_what_their_permissions_allow()
    {
        var owner = _store.NewShopper();
        var id = await owner.StartChat(Secret);

        var clerk = await _store.Staff("Clerk", "orders.view");
        await ExpectNothing(clerk, id, HttpStatusCode.Forbidden);
        Assert.Equal(HttpStatusCode.Forbidden, (await clerk.Get("/api/chat/conversations?scope=waiting")).Status);
        Assert.Equal(HttpStatusCode.Forbidden, await clerk.RefusedBy());

        // Sees that somebody waits, not who nor what about.
        var watcher = await _store.Staff("Watcher", "support.view");
        await ExpectNothing(watcher, id, HttpStatusCode.NotFound, HttpStatusCode.Forbidden);
        var waiting = await watcher.Get("/api/chat/conversations?scope=waiting&limit=100");
        waiting.Ok();
        Assert.Contains(waiting.Body["items"].AsArray(), x => (long)x["id"] == id && x["customerName"] == null && x["preview"] == null);
        Assert.DoesNotContain("7391", waiting.Text);
        await using (var hub = await watcher.Connect())
        {
            await ExpectRefusals(hub, id);
        }

        // A colleague has it: an agent has no more right to it than the watcher.
        await (await _store.Agent("An")).Claim(id);
        var other = await _store.Agent("Binh");
        await ExpectNothing(other, id, HttpStatusCode.NotFound);
        await using (var hub = await other.Connect())
        {
            await ExpectRefusals(hub, id);
        }

        Assert.Equal(HttpStatusCode.Unauthorized, (await new Session(_store.ApiUrl).Get($"/api/chat/conversations/{id}")).Status);
        Assert.Equal(HttpStatusCode.Unauthorized, await new Session(_store.ApiUrl).RefusedBy());
    }

    /// <summary>T09: a key of the store owner, with every permission it may have.</summary>
    [Fact]
    public async Task An_api_key_cannot_chat()
    {
        var id = await _store.NewShopper().StartChat(Secret);
        var key = (string)(await _store.Owner.Post("/api/api-keys", new { name = "Chat " + id, permissions = new[] { "orders.view", "support.manage" } })).Ok()["key"];
        var robot = new Session(_store.ApiUrl) { Headers = { ["Authorization"] = "Bearer " + key } };

        (await robot.Post("/api/orders/grid", new { pagination = new { start = 0, number = 1 }, search = new { }, sort = new { } })).Ok();
        await ExpectNothing(robot, id, HttpStatusCode.Forbidden);
        Assert.Equal(HttpStatusCode.Forbidden, await robot.RefusedBy());
    }

    /// <summary>T15: a page of another site, with the cookies of the visitor.</summary>
    [Fact]
    public async Task Pages_of_other_sites_cannot_connect_or_write()
    {
        var shopper = _store.NewShopper();
        await shopper.StartChat(Secret);
        var agent = await _store.Agent("An");

        foreach (var session in new[] { shopper, agent })
        {
            Assert.Equal(HttpStatusCode.Forbidden, await session.RefusedBy("https://evil.example"));
            Assert.Equal(HttpStatusCode.SwitchingProtocols, await session.RefusedBy());
        }

        Assert.Equal(HttpStatusCode.SwitchingProtocols, await agent.RefusedBy(_store.AdminUrl));

        shopper.Headers["Origin"] = "https://evil.example";
        Assert.Equal(HttpStatusCode.Forbidden, (await shopper.Post("/api/chat/conversations", new { clientRequestId = Guid.NewGuid(), firstMessage = Session.Text("x") })).Status);
    }

    /// <summary>T05: the same message over both ways at once, then again because the answer was lost.</summary>
    [Fact]
    public async Task A_message_sent_twice_is_saved_once()
    {
        var shopper = _store.NewShopper();
        var id = await shopper.StartChat("Xin chào");
        await using var hub = await shopper.Connect();
        var events = 0;
        hub.On<JsonElement>("MessageReceived", _ => events++);
        await hub.InvokeAsync<JsonElement>("JoinConversation", id);

        var message = Session.Text("Một lần thôi", Guid.NewGuid());
        var path = $"/api/chat/conversations/{id}/messages";
        var byHttp = shopper.Post(path, message);
        var byHub = hub.InvokeAsync<JsonElement>("SendMessage", id, message);
        await Task.WhenAll(byHttp, byHub);
        var again = (await shopper.Post(path, message)).Ok();

        Assert.Equal(2, (await byHttp).Ok()["seq"].GetValue<long>());
        Assert.Equal(2, (await byHub).GetProperty("seq").GetInt64());
        Assert.Equal(2, again["seq"].GetValue<long>());
        Assert.Equal(1L, await _store.Scalar<long>("select count(*) from t_vibecommerce_chat_messages where \"ConversationId\" = $1 and \"Text\" = 'Một lần thôi'", id));
        await Task.Delay(500);
        Assert.Equal(1, events);
    }

    /// <summary>T18: what somebody may do ends at once, and the customer does not wait for somebody who is gone.</summary>
    [Theory]
    [InlineData("role")]
    [InlineData("disabled")]
    public async Task An_agent_who_loses_access_stops_receiving(string how)
    {
        var shopper = _store.NewShopper();
        var id = await shopper.StartChat("Có ai không?");
        var agent = await _store.Agent("Leaver" + how);
        await agent.Claim(id);
        await using var hub = await agent.Connect();
        var received = 0;
        var closed = new TaskCompletionSource();
        hub.On<JsonElement>("MessageReceived", _ => received++);
        hub.Closed += _ =>
        {
            closed.TrySetResult();
            return Task.CompletedTask;
        };
        await hub.InvokeAsync<JsonElement>("JoinConversation", id);
        await shopper.Say(id, "Một");
        await Wait.Until(() => received == 1);

        if (how == "role")
        {
            (await _store.Owner.Send(System.Net.Http.HttpMethod.Put, $"/api/roles/{agent.RoleId}", new { name = "Role of " + agent.Name, permissions = new[] { "orders.view" } })).Ok();
        }
        else
        {
            var account = (await _store.Owner.Get($"/api/staff/{agent.UserId}")).Ok();
            account["isActive"] = false;
            (await _store.Owner.Send(System.Net.Http.HttpMethod.Put, $"/api/staff/{agent.UserId}", account)).Ok();
        }

        await closed.Task.WaitAsync(TimeSpan.FromSeconds(10));
        await shopper.Say(id, "Hai");
        await Task.Delay(500);
        Assert.Equal(1, received);
        Assert.NotEqual(HttpStatusCode.OK, (await agent.Get($"/api/chat/conversations/{id}/messages")).Status);
        // Back in the queue for whoever is there.
        await (await _store.Agent("An")).Claim(id);
    }

    private async Task<Session> Seller()
    {
        var name = "seller" + Guid.NewGuid().ToString("N")[..8];
        (await _store.Owner.Post("/api/vendors", new { name, slug = name, email = name + "@example.test", isActive = true })).Ok();
        var vendorId = await _store.Scalar<long>("select \"Id\" from t_vibecommerce_core_vendors where \"Slug\" = $1", name);
        (await _store.Owner.Post("/api/vendor-accounts", new { fullName = name, email = name + "@example.test", password = StoreEnvironment.Password, vendorId, isActive = true })).Ok();
        return await _store.NewShopper().SignInAt("/vendor/login", name + "@example.test", StoreEnvironment.Password);
    }

    private async Task<Session> Shipper()
    {
        var email = $"shipper{Guid.NewGuid():N}@example.test";
        (await _store.Owner.Post("/api/shippers", new { fullName = "Shipper", email, password = StoreEnvironment.Password, isActive = true })).Ok();
        return await _store.NewShopper().SignInAt("/shipper/login", email, StoreEnvironment.Password);
    }

    /// <param name="write">When writing is already refused for want of a permission.</param>
    private static async Task ExpectNothing(Session session, long id, HttpStatusCode read, HttpStatusCode? write = null)
    {
        var path = $"/api/chat/conversations/{id}";
        foreach (var (answer, status) in new[]
        {
            (await session.Get(path), read), (await session.Get(path + "/messages"), read), (await session.Post(path + "/messages", Session.Text("Cho tôi vào")), write ?? read),
            (await session.Post(path + "/read", new { throughSeq = 1 }), write ?? read)
        })
        {
            Assert.Equal(status, answer.Status);
            Assert.DoesNotContain("7391", answer.Text);
        }
    }

    private static async Task ExpectRefusals(HubConnection hub, long id)
    {
        foreach (var call in new Func<Task>[]
        {
            () => hub.InvokeAsync("JoinConversation", id), () => hub.InvokeAsync("SendMessage", id, Session.Text("Cho tôi vào")),
            () => hub.InvokeAsync("MarkRead", id, 1L), () => hub.InvokeAsync("Typing", id, true)
        })
        {
            Assert.Contains("chat-not-found", (await Assert.ThrowsAsync<HubException>(call)).Message);
        }
    }
}

public static class Wait
{
    public static async Task Until(Func<bool> condition)
    {
        for (var until = DateTime.UtcNow.AddSeconds(10); !condition(); await Task.Delay(50))
        {
            Assert.True(DateTime.UtcNow < until, "It did not happen within 10 seconds.");
        }
    }
}
