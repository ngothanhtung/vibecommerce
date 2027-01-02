using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using VibeCommerce.Infrastructure;
using VibeCommerce.Infrastructure.Security;
using VibeCommerce.IntegrationTests.BackOffice;
using VibeCommerce.Module.Chat.BackOffice.Services;
using VibeCommerce.Module.Chat.BackOffice.ViewModels;
using VibeCommerce.Module.Chat.FrontStore.Services;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Realtime;
using VibeCommerce.Module.Chat.Security;
using VibeCommerce.Module.Chat.Services;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.Chat;

/// <summary>
/// Base of the live chat tests. Every call gets its own scope, so its own DbContext and connection, like two requests in two
/// hosts would. The cash register host that runs the tests has no hub: the tests deliver signals themselves.
/// </summary>
public abstract class ChatTests(PosApiFactory factory) : IAsyncLifetime
{
    private readonly Dictionary<string, string> _before = [];

    protected PosApiFactory Factory { get; } = factory;

    public Task InitializeAsync() => Set(("Chat.Enabled", "true"), ("Chat.MessagesPerMinute", "600"), ("Chat.NewConversationsPerMinute", "600"));

    public Task DisposeAsync() => Set([.. _before.Select(x => (x.Key, x.Value))]);

    protected Task Set(params (string Key, string Value)[] settings) => Factory.InScope(async services =>
    {
        var db = services.GetRequiredService<VibeDbContext>();
        foreach (var (key, value) in settings)
        {
            var row = await db.Set<AppSetting>().SingleOrDefaultAsync(x => x.Id == key);
            _before.TryAdd(key, row?.Value ?? "false");
            if (row == null)
            {
                db.Add(new AppSetting(key) { Module = "Core", Value = value });
            }
            else
            {
                row.Value = value;
            }
        }

        await db.SaveChangesAsync();
        ((IConfigurationRoot)services.GetRequiredService<IConfiguration>()).Reload();
    });

    protected Task<T> Db<T>(Func<VibeDbContext, Task<T>> action) => Factory.InScope(services => action(services.GetRequiredService<VibeDbContext>()));

    protected Task<T> Chat<T>(Func<IChatService, Task<T>> action) => Factory.InScope(services => action(ChatOf(services)));

    /// <summary>With the cards of the storefronts, which the cash register host does not load.</summary>
    private static ChatService ChatOf(IServiceProvider services) =>
        services.New<ChatService>((object)new List<IChatCardSource> { services.New<ProductChatCardSource>(), services.New<OrderChatCardSource>() });

    protected Task<T> Shop<T>(Func<ICustomerChatService, Task<T>> action) => Factory.InScope(services => action(services.New<CustomerChatService>(ChatOf(services))));

    protected Task<T> Desk<T>(Func<IChatAgentService, Task<T>> action) => Factory.InScope(services => action(services.New<ChatAgentService>()));

    protected Task<User> Customer(string name = "Khách thử") => Db(db => TestData.Customer(db, name));

    protected Task<User> Guest() => Db(async db =>
    {
        var guest = await TestData.Customer(db, "Guest");
        guest.Email = guest.UserName = guest.UserGuid + WorkContext.GuestEmailDomain;
        guest.NormalizedEmail = guest.NormalizedUserName = guest.Email.ToUpperInvariant();
        await db.SaveChangesAsync();
        return guest;
    });

    /// <summary>A staff member with a role of its own holding these permissions.</summary>
    protected Task<User> Staff(params string[] permissions) => Db(async db =>
    {
        var name = TestData.Unique("support");
        var role = new Role { Name = name, NormalizedName = name.ToUpperInvariant(), Scope = AccountType.Staff };
        var user = await TestData.Customer(db, "Nhân viên " + name);
        user.AccountType = AccountType.Staff;
        user.Roles.Add(new UserRole { Role = role, User = user });
        await db.SaveChangesAsync();
        db.AddRange(permissions.Select(x => new IdentityRoleClaim<long> { RoleId = role.Id, ClaimType = PermissionNames.ClaimType, ClaimValue = x }));
        await db.SaveChangesAsync();
        return user;
    });

    protected Task<User> Agent() => Staff(SupportPermissions.View, SupportPermissions.Handle);

    protected Task<User> Manager() => Staff(SupportPermissions.Manage);

    protected static SendMessageInput Text(string text, Guid? id = null) => new() { ClientMessageId = id ?? Guid.NewGuid(), Text = text };

    protected static StartConversationInput First(string text = "Xin chào", Guid? id = null) => new() { ClientRequestId = id ?? Guid.NewGuid(), FirstMessage = Text(text) };

    /// <summary>A conversation the customer started.</summary>
    protected async Task<long> Start(User customer, string text = "Xin chào") => Ok(await Chat(x => x.Start(customer.Id, First(text)))).ConversationId;

    /// <summary>… and the staff member took.</summary>
    protected async Task<long> Start(User customer, User agent)
    {
        var id = await Start(customer);
        Ok(await Desk(x => x.Claim(agent.Id, id, new ClaimConversationForm { ExpectedVersion = 1 })));
        return id;
    }

    protected Task<Result<ChatMessageVm>> Say(User customer, long id, string text) => Chat(x => x.Send(customer.Id, ParticipantKind.Customer, id, Text(text)));

    protected Task<Result<ChatMessageVm>> Answer(User agent, long id, string text) => Chat(x => x.Send(agent.Id, ParticipantKind.Agent, id, Text(text)));

    protected Task<Conversation> Row(long id) => Db(db => db.Set<Conversation>().AsNoTracking().SingleAsync(x => x.Id == id));

    protected static T Ok<T>(Result<T> result)
    {
        Assert.True(result.Success, result.Error);
        return result.Value;
    }

    protected static void Refused<T>(string code, Result<T> result)
    {
        Assert.False(result.Success);
        Assert.Equal(code, result.Error);
    }

    protected static void Refused(string code, Result result)
    {
        Assert.False(result.Success);
        Assert.Equal(code, result.Error);
    }

    /// <summary>A host's side of the live connection with made up browsers: what each of them is sent.</summary>
    protected RealtimeHost Realtime() => new(Factory);

    protected sealed class RealtimeHost : IChatPusher
    {
        private readonly ChatDelivery _delivery;

        public RealtimeHost(PosApiFactory factory) =>
            _delivery = new ChatDelivery(Connections, this, factory.Services.GetRequiredService<IServiceScopeFactory>(), NullLogger<ChatDelivery>.Instance);

        public ChatConnections Connections { get; } = new();

        private ConcurrentQueue<(string Connection, string Event, object Payload)> Sent { get; } = [];

        public HashSet<string> Aborted { get; } = [];

        public void Open(string name, User user, ParticipantKind kind, params long[] joined)
        {
            var connection = new ChatConnection(name, user.Id, kind, () => Aborted.Add(name));
            foreach (var id in joined)
            {
                connection.Join(id);
            }

            Connections.Add(connection);
        }

        public Task Send(string connectionId, string eventName, object payload)
        {
            Sent.Enqueue((connectionId, eventName, payload));
            return Task.CompletedTask;
        }

        public Task Deliver(ChatSignal signal) => _delivery.Deliver(signal);

        /// <summary>What the browser was sent since the last look.</summary>
        public List<(string Event, object Payload)> Take(string connection)
        {
            var mine = Sent.Where(x => x.Connection == connection).Select(x => (x.Event, x.Payload)).ToList();
            var others = Sent.Where(x => x.Connection != connection).ToList();
            Sent.Clear();
            others.ForEach(Sent.Enqueue);
            return mine;
        }
    }
}
