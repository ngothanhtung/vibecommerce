using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using VibeCommerce.IntegrationTests.BackOffice;
using VibeCommerce.Module.Chat.BackOffice.Services;
using VibeCommerce.Module.Chat.BackOffice.ViewModels;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Realtime;
using VibeCommerce.Module.Chat.Services;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Events;
using VibeCommerce.Module.Core.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.Chat;

/// <summary>Signals between hosts, who is sent what, and staff who lose their rights (spec T08, T10, T14, T18 at the service level).</summary>
[Collection(PosCollection.Name)]
public class RealtimeTests(PosApiFactory factory) : ChatTests(factory)
{
    /// <summary>Everything PostgreSQL passes on while <paramref name="action"/> runs.</summary>
    private async Task<List<(string Raw, ChatSignal Signal)>> Listen(Func<Task> action)
    {
        var payloads = new ConcurrentQueue<string>();
        await using var connection = new NpgsqlConnection(Factory.ConnectionString);
        connection.Notification += (_, e) => payloads.Enqueue(e.Payload);
        await connection.OpenAsync();
        await using (var listen = new NpgsqlCommand($"LISTEN {ChatSignals.Channel}", connection))
        {
            await listen.ExecuteNonQueryAsync();
        }

        await action();
        using var quiet = new CancellationTokenSource(TimeSpan.FromMilliseconds(400));
        try
        {
            while (true)
            {
                await connection.WaitAsync(quiet.Token);
            }
        }
        catch (OperationCanceledException)
        {
        }

        return [.. payloads.Select(x => (x, ChatSignals.Read(x)))];
    }

    [Fact]
    public async Task Signals_say_where_but_not_what_and_only_after_the_commit()
    {
        var customer = await Customer();
        long id = 0;
        var signals = await Listen(async () =>
        {
            id = await Start(customer, "BI-MAT-1");
            Ok(await Say(customer, id, "BI-MAT-2"));
            Ok(await Chat(x => x.MarkRead(customer.Id, ParticipantKind.Customer, id, 2)));
            await Chat(x => x.SetTyping(customer.Id, ParticipantKind.Customer, id, true));
            // Refused: rolled back, so nobody hears of it.
            await Chat(x => x.Send(customer.Id, ParticipantKind.Customer, id, new SendMessageInput { ClientMessageId = Guid.NewGuid(), Type = ChatMessageType.Product, ReferenceId = -1, Text = "BI-MAT-3" }));
            await Factory.InScope(async services =>
            {
                var db = services.GetRequiredService<VibeDbContext>();
                await using var transaction = await db.Database.BeginTransactionAsync();
                await ChatSignals.Send(db, ChatSignal.ForRead(id, ParticipantKind.Agent, 99));
            });
        });
        Assert.All(signals, x => Assert.DoesNotContain("BI-MAT", x.Raw));
        Assert.Equal(
            [(ChatSignalType.Message, 1), (ChatSignalType.Message, 2), (ChatSignalType.Read, 2), (ChatSignalType.Typing, 0)],
            signals.Where(x => x.Signal.ConversationId == id).Select(x => (x.Signal.Type, x.Signal.Number)));
        Assert.Null(ChatSignals.Read("not json"));
    }

    [Fact]
    public async Task Everybody_gets_what_they_may_see_and_nothing_else()
    {
        var (customer, stranger, agent, colleague, manager, viewer) = (await Customer(), await Customer(), await Agent(), await Agent(), await Manager(), await Staff("support.view"));
        var id = await Start(customer);
        var host = Realtime();
        host.Open("customer tab 1", customer, ParticipantKind.Customer, id);
        host.Open("customer tab 2", customer, ParticipantKind.Customer);
        // A connection that says it joined gets nothing by that.
        host.Open("stranger", stranger, ParticipantKind.Customer, id);
        host.Open("agent", agent, ParticipantKind.Agent);
        host.Open("colleague", colleague, ParticipantKind.Agent);
        host.Open("manager looking", manager, ParticipantKind.Agent, id);
        host.Open("viewer", viewer, ParticipantKind.Agent);
        List<string> Names(string who) => [.. host.Take(who).Select(x => x.Event)];

        // Waiting: staff hear that the queue moved, the customer's tabs get the message.
        Ok(await Say(customer, id, "Alo"));
        await host.Deliver(new ChatSignal(ChatSignalType.Message, id, 2, Queue: true));
        foreach (var tab in new[] { "customer tab 1", "customer tab 2" })
        {
            var message = Assert.IsType<ChatMessageVm>(Assert.Single(host.Take(tab)).Payload);
            Assert.Equal((2L, "Alo", true), (message.Seq, message.Text, message.IsMine));
        }

        Assert.False(Assert.IsType<ChatMessageVm>(Assert.Single(host.Take("manager looking")).Payload).IsMine);
        foreach (var staff in new[] { "agent", "colleague", "viewer" })
        {
            var (name, payload) = Assert.Single(host.Take(staff));
            Assert.Equal((ChatEvents.ConversationChanged, new ConversationChangedEvent(id, 1)), (name, (ConversationChangedEvent)payload));
        }

        Assert.Equal([ChatEvents.AccessRevoked], Names("stranger"));

        // Taken: those who watched the queue hear once more, then nothing.
        Ok(await Desk(x => x.Claim(agent.Id, id, new ClaimConversationForm { ExpectedVersion = 1 })));
        await host.Deliver(ChatSignal.ForConversation(await Row(id), null));
        Assert.Equal([ChatEvents.ConversationChanged], Names("colleague"));
        Assert.Equal([ChatEvents.ConversationChanged], Names("agent"));
        host.Take("viewer");
        host.Take("customer tab 1");
        host.Take("manager looking");
        Ok(await Answer(agent, id, "Chào bạn"));
        await host.Deliver(ChatSignal.ForMessage(await Row(id)));
        Assert.Equal([ChatEvents.MessageReceived], Names("agent"));
        Assert.Equal([ChatEvents.MessageReceived], Names("customer tab 1"));
        Assert.Equal([ChatEvents.MessageReceived], Names("manager looking"));
        Assert.Empty(Names("colleague"));
        Assert.Empty(Names("viewer"));
        Assert.Empty(Names("stranger"));

        await host.Deliver(ChatSignal.ForTyping(id, ParticipantKind.Agent, true));
        Assert.Equal([ChatEvents.TypingChanged], Names("customer tab 1"));
        Assert.Empty(Names("agent"));
        Assert.Empty(Names("colleague"));
        await host.Deliver(ChatSignal.ForRead(id, ParticipantKind.Customer, 3));
        Assert.Equal(new ReadAdvancedEvent(id, ParticipantKind.Customer, 3), Assert.Single(host.Take("agent")).Payload);
        Assert.Empty(Names("colleague"));
    }

    [Fact]
    public async Task Both_tabs_of_the_first_staff_member_lose_the_conversation()
    {
        var (customer, first, second) = (await Customer(), await Agent(), await Agent());
        var id = await Start(customer, first);
        var host = Realtime();
        host.Open("old tab 1", first, ParticipantKind.Agent, id);
        host.Open("old tab 2", first, ParticipantKind.Agent);
        host.Open("new", second, ParticipantKind.Agent);

        var version = (await Row(id)).Version;
        Ok(await Desk(x => x.Transfer(first.Id, id, new TransferConversationForm { AgentId = second.Id, ExpectedVersion = version })));
        // The message overtakes the signal of the transfer: the old tabs still get nothing of it.
        Ok(await Say(customer, id, "Sau khi chuyển"));
        await host.Deliver(ChatSignal.ForMessage(await Row(id)));
        Assert.DoesNotContain(host.Take("old tab 1"), x => x.Event == ChatEvents.MessageReceived);
        Assert.Empty(host.Take("old tab 2"));
        Assert.Equal(ChatEvents.MessageReceived, Assert.Single(host.Take("new")).Event);

        await host.Deliver(ChatSignal.ForConversation(await Row(id), first.Id));
        foreach (var tab in new[] { "old tab 1", "old tab 2" })
        {
            Assert.Equal((ChatEvents.AccessRevoked, new AccessRevokedEvent(id)), Assert.Single(host.Take(tab)));
        }

        Assert.Equal(ChatEvents.ConversationChanged, Assert.Single(host.Take("new")).Event);
    }

    [Fact]
    public async Task Staff_who_lose_their_rights_lose_their_conversations_and_connections()
    {
        foreach (var how in new[] { "disabled", "deleted", "role", "two-factor" })
        {
            var (customer, agent, colleague) = (await Customer(), await Agent(), await Agent());
            var (active, pending, resolved) = (await Start(customer, agent), await Start(customer, agent), await Start(customer, agent));
            Ok(await Desk(x => x.ChangeStatus(agent.Id, pending, new ConversationStatusForm { Status = ConversationStatus.Pending, ExpectedVersion = 3 })));
            Ok(await Desk(x => x.ChangeStatus(agent.Id, resolved, new ConversationStatusForm { Status = ConversationStatus.Resolved, ExpectedVersion = 3 })));
            var host = Realtime();
            host.Open("agent", agent, ParticipantKind.Agent, active);
            host.Open("colleague", colleague, ParticipantKind.Agent);

            long? told = agent.Id;
            switch (how)
            {
                case "disabled":
                    await Db(db => db.Set<User>().Where(x => x.Id == agent.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsActive, false)));
                    break;
                case "deleted":
                    await Db(db => db.Set<User>().Where(x => x.Id == agent.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsDeleted, true)));
                    break;
                case "role":
                    await Db(db => db.Set<UserRole>().Where(x => x.UserId == agent.Id).ExecuteDeleteAsync());
                    break;
                default:
                    await Db(db => db.Set<User>().Where(x => x.Id == colleague.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.TwoFactorEnabled, true)));
                    await Set(("Security.RequireStaffTwoFactor", "true"));
                    told = null;
                    break;
            }

            // At once, before anything was tidied up: nothing more to read, nothing more to send.
            Refused(ChatErrors.NotFound, await Answer(agent, active, "Vẫn đây"));
            Ok(await Say(customer, active, "Tin sau khi mất quyền"));
            await host.Deliver(ChatSignal.ForMessage(await Row(active)));
            Assert.DoesNotContain(host.Take("agent"), x => x.Event == ChatEvents.MessageReceived);

            var signals = await Listen(() => Factory.InScope(services =>
                new StaffAccessChatHandler(ScopesWithDesk(), Microsoft.Extensions.Logging.Abstractions.NullLogger<StaffAccessChatHandler>.Instance).Handle(new StaffAccessChanged { UserId = told }, default)));
            foreach (var (_, signal) in signals)
            {
                await host.Deliver(signal);
            }

            Assert.Equal(["agent"], host.Aborted);
            Assert.Equal((ConversationStatus.Waiting, null), ((await Row(active)).Status, (await Row(active)).AssignedAgentId));
            Assert.Equal((ConversationStatus.Waiting, null), ((await Row(pending)).Status, (await Row(pending)).AssignedAgentId));
            // Settled ones stay as they are until the customer writes again.
            Assert.Equal(ConversationStatus.Resolved, (await Row(resolved)).Status);
            var history = await Db(db => db.Set<ConversationAssignment>().AsNoTracking().Where(x => x.ConversationId == active).OrderBy(x => x.Id).LastAsync());
            Assert.Equal(((long?)agent.Id, null, null), (history.FromAgentId, history.ToAgentId, history.ChangedById));
            await Set(("Security.RequireStaffTwoFactor", "false"));
        }
    }

    /// <summary>The back office's services are not registered in this host.</summary>
    private IServiceScopeFactory ScopesWithDesk() => new DeskScopes(Factory.Services.GetRequiredService<IServiceScopeFactory>());

    private sealed class DeskScopes(IServiceScopeFactory inner) : IServiceScopeFactory
    {
        public IServiceScope CreateScope() => new DeskScope(inner.CreateScope());

        private sealed class DeskScope(IServiceScope inner) : IServiceScope, IServiceProvider
        {
            public IServiceProvider ServiceProvider => this;

            public object GetService(Type serviceType) => serviceType == typeof(IChatAgentService) ? inner.ServiceProvider.New<ChatAgentService>() : inner.ServiceProvider.GetService(serviceType);

            public void Dispose() => inner.Dispose();
        }
    }

    [Fact]
    public async Task The_listener_comes_back_and_asks_for_what_was_missed()
    {
        var customer = await Customer();
        var id = await Start(customer);
        var host = Realtime();
        host.Open("customer", customer, ParticipantKind.Customer, id);
        var configuration = Factory.Services.GetRequiredService<Microsoft.Extensions.Configuration.IConfiguration>();
        var delivery = new ChatDelivery(host.Connections, host, Factory.Services.GetRequiredService<IServiceScopeFactory>(), Microsoft.Extensions.Logging.Abstractions.NullLogger<ChatDelivery>.Instance);
        using var listener = new ChatSignalListener(configuration, delivery, host.Connections, Microsoft.Extensions.Logging.Abstractions.NullLogger<ChatSignalListener>.Instance);
        await listener.StartAsync(default);

        async Task<List<string>> Until(string expected)
        {
            var seen = new List<string>();
            for (var i = 0; i < 100 && !seen.Contains(expected); i++)
            {
                await Task.Delay(50);
                seen.AddRange(host.Take("customer").Select(x => x.Event));
            }

            Assert.Contains(expected, seen);
            return seen;
        }

        Task<int> Listeners() => Db(db => db.Database.SqlQueryRaw<int>("SELECT count(*)::int AS \"Value\" FROM pg_stat_activity WHERE application_name = 'vibecommerce-chat'").SingleAsync());
        while (await Listeners() == 0)
        {
            await Task.Delay(50);
        }

        await Task.Delay(200);
        Ok(await Say(customer, id, "trước"));
        await Until(ChatEvents.MessageReceived);

        // The database cuts the connection; the message sent meanwhile is saved and found over HTTP.
        await Db(db => db.Database.ExecuteSqlRawAsync("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'vibecommerce-chat'"));
        Ok(await Say(customer, id, "trong lúc đứt"));
        Assert.Equal(3, Ok(await Chat(x => x.GetMessages(customer.Id, ParticipantKind.Customer, id, null, null, null))).Items.Count);
        await Until(ChatEvents.ResyncRequested);
        Ok(await Say(customer, id, "sau"));
        await Until(ChatEvents.MessageReceived);

        // Turning live chat off ends the connections.
        await Set(("Chat.Enabled", "false"));
        Assert.Equal(["customer"], host.Aborted);
        await listener.StopAsync(default);
    }
}
