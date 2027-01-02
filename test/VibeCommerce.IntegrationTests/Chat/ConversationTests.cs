using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.IntegrationTests.BackOffice;
using VibeCommerce.Module.Chat.BackOffice.ViewModels;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Security;
using VibeCommerce.Module.Chat.Services;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.Chat;

/// <summary>Starting, sending, reading, claiming and handing over (spec T02–T06 and T09–T13 at the service level).</summary>
[Collection(PosCollection.Name)]
public class ConversationTests(PosApiFactory factory) : ChatTests(factory)
{
    [Fact]
    public async Task A_guest_reads_their_conversation_for_a_day_and_nobody_elses()
    {
        var (guest, other, customer) = (await Guest(), await Guest(), await Customer());
        var id = await Start(guest);
        Assert.Equal(id, Assert.Single(Ok(await Shop(x => x.GetList(guest.Id, null, null))).Items).Id);
        Assert.Single(Ok(await Chat(x => x.GetMessages(guest.Id, ParticipantKind.Customer, id, null, null, null))).Items);

        Refused(ChatErrors.NotFound, await Shop(x => x.Get(other.Id, id)));
        Refused(ChatErrors.NotFound, await Chat(x => x.GetMessages(other.Id, ParticipantKind.Customer, id, null, null, null)));
        Refused(ChatErrors.NotFound, await Say(other, id, "Của tôi?"));

        async Task Age(long conversation) => await Db(db => db.Set<Conversation>().Where(x => x.Id == conversation)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.LastMessageOn, DateTimeOffset.UtcNow.AddHours(-25))));
        await Age(id);
        Refused(ChatErrors.NotFound, await Shop(x => x.Get(guest.Id, id)));
        Refused(ChatErrors.NotFound, await Chat(x => x.GetMessages(guest.Id, ParticipantKind.Customer, id, null, null, null)));
        Refused(ChatErrors.NotFound, await Chat(x => x.Join(guest.Id, ParticipantKind.Customer, id)));
        Refused(ChatErrors.NotFound, await Say(guest, id, "Còn đó không?"));
        Assert.Empty(Ok(await Shop(x => x.GetList(guest.Id, null, null))).Items);

        // A signed-in customer keeps the history.
        var own = await Start(customer);
        await Age(own);
        Assert.Equal(own, Ok(await Shop(x => x.Get(customer.Id, own))).Id);
    }

    [Fact]
    public async Task Starting_twice_at_the_same_time_makes_one_conversation()
    {
        var customer = await Customer();
        var input = First("Còn hàng không?");
        var results = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Chat(x => x.Start(customer.Id, input))));
        Assert.Single(results.Select(x => Ok(x).ConversationId).Distinct());
        Assert.Single(results.Select(x => x.Value.Message.Id).Distinct());
        Assert.Single(results, x => x.Value.IsNew);
        var id = results[0].Value.ConversationId;
        Assert.Equal(1, await Db(db => db.Set<ConversationMessage>().CountAsync(x => x.ConversationId == id)));
        Assert.Equal(1, await Db(db => db.Set<StaffNotification>().CountAsync(x => x.Kind == StaffNotificationKinds.NewConversation && x.EntityId == id)));

        input.FirstMessage.Text = "Nội dung khác";
        Refused(ChatErrors.IdempotencyConflict, await Chat(x => x.Start(customer.Id, input)));
        // Somebody else may use the same id.
        input.FirstMessage.ClientMessageId = Guid.NewGuid();
        var other = await Customer();
        Assert.NotEqual(id, Ok(await Chat(x => x.Start(other.Id, input))).ConversationId);
    }

    [Fact]
    public async Task Of_several_staff_one_gets_the_conversation()
    {
        var id = await Start(await Customer());
        var staff = await Task.WhenAll(Agent(), Agent(), Agent());
        var results = await Task.WhenAll(staff.Select(x => Desk(desk => desk.Claim(x.Id, id, new ClaimConversationForm { ExpectedVersion = 1 }))));
        var winner = Assert.Single(results, x => x.Success).Value;
        Assert.All(results.Where(x => !x.Success), x => Assert.Equal(ChatErrors.AlreadyAssigned, x.Error));
        Assert.Equal((ConversationStatus.Active, true), (winner.Status, winner.IsMine));
        var assignment = await Db(db => db.Set<ConversationAssignment>().AsNoTracking().SingleAsync(x => x.ConversationId == id));
        Assert.Equal(((long?)null, winner.AssignedAgentId, winner.AssignedAgentId), (assignment.FromAgentId, assignment.ToAgentId, assignment.ChangedById));
    }

    [Fact]
    public async Task A_customer_who_keeps_writing_does_not_make_claiming_fail()
    {
        var customer = await Customer();
        var id = await Start(customer);
        Ok(await Say(customer, id, "Alo?"));
        Ok(await Say(customer, id, "Có ai không?"));
        var agent = await Agent();
        Assert.True(Ok(await Desk(x => x.Claim(agent.Id, id, new ClaimConversationForm { ExpectedVersion = 1 }))).IsMine);
        var other = await Start(customer);
        Refused(ChatErrors.StaleVersion, await Desk(x => x.Claim(agent.Id, other, new ClaimConversationForm { ExpectedVersion = 9 })));
    }

    [Fact]
    public async Task Sending_again_gives_the_first_answer()
    {
        var (customer, agent) = (await Customer(), await Agent());
        var id = await Start(customer, agent);
        var input = Text("Gửi lại");
        var results = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => Chat(x => x.Send(customer.Id, ParticipantKind.Customer, id, input))));
        Assert.Single(results.Select(x => (Ok(x).Id, x.Value.Seq)).Distinct());
        Assert.Equal(2, await Db(db => db.Set<ConversationMessage>().CountAsync(x => x.ConversationId == id)));

        // Also when the conversation was closed before the repeat arrived.
        foreach (var status in new[] { ConversationStatus.Resolved, ConversationStatus.Closed })
        {
            var version = (await Row(id)).Version;
            Ok(await Desk(x => x.ChangeStatus(agent.Id, id, new ConversationStatusForm { Status = status, ExpectedVersion = version })));
        }

        Assert.Equal(results[0].Value.Id, Ok(await Chat(x => x.Send(customer.Id, ParticipantKind.Customer, id, input))).Id);
        Refused(ChatErrors.Closed, await Say(customer, id, "Tin mới"));
    }

    [Fact]
    public async Task Fifty_messages_from_both_sides_at_once_are_numbered_without_holes()
    {
        var (customer, agent) = (await Customer(), await Agent());
        var id = await Start(customer, agent);
        var failures = 0;
        var sends = Enumerable.Range(0, 50).Select(i => i % 2 == 0 ? Say(customer, id, $"khách {i}") : Answer(agent, id, $"nhân viên {i}")).ToList();
        // Some that end in a rollback in between.
        sends.AddRange(Enumerable.Range(0, 5).Select(_ => Chat(x => x.Send(customer.Id, ParticipantKind.Customer, id,
            new SendMessageInput { ClientMessageId = Guid.NewGuid(), Type = ChatMessageType.Product, ReferenceId = -1, Text = "?" }))));
        foreach (var result in await Task.WhenAll(sends))
        {
            failures += result.Success ? 0 : 1;
        }

        Assert.Equal(5, failures);
        var numbers = await Db(db => db.Set<ConversationMessage>().Where(x => x.ConversationId == id).OrderBy(x => x.Seq).Select(x => x.Seq).ToListAsync());
        Assert.Equal(Enumerable.Range(1, 51).Select(x => (long)x), numbers);
        Assert.Equal(51, (await Row(id)).LastSeq);
    }

    [Fact]
    public async Task Pages_go_back_and_forth_in_order()
    {
        var customer = await Customer();
        var id = await Start(customer);
        for (var i = 2; i <= 12; i++)
        {
            Ok(await Say(customer, id, $"tin {i}"));
        }

        async Task<ChatMessagePage> Page(long? before, long? after, int? limit) => Ok(await Chat(x => x.GetMessages(customer.Id, ParticipantKind.Customer, id, before, after, limit)));
        static long[] Numbers(ChatMessagePage page) => [.. page.Items.Select(x => x.Seq)];
        var newest = await Page(null, null, 5);
        Assert.Equal(([8, 9, 10, 11, 12], true, 12L), (Numbers(newest), newest.HasMore, newest.LastSeq), new PageComparer());
        var middle = Numbers(await Page(8, null, 5));
        Assert.Equal([3, 4, 5, 6, 7], middle);
        var first = await Page(3, null, 5);
        Assert.Equal(([1, 2], false, 12L), (Numbers(first), first.HasMore, first.LastSeq), new PageComparer());
        var next = Numbers(await Page(null, 4, 3));
        Assert.Equal([5, 6, 7], next);
        var last = await Page(null, 10, 3);
        Assert.Equal(([11, 12], false, 12L), (Numbers(last), last.HasMore, last.LastSeq), new PageComparer());
        Refused(ChatErrors.InvalidRequest, await Chat(x => x.GetMessages(customer.Id, ParticipantKind.Customer, id, 5, 2, null)));
        Refused(ChatErrors.InvalidRequest, await Chat(x => x.GetMessages(customer.Id, ParticipantKind.Customer, id, null, null, 0)));
    }

    private sealed class PageComparer : System.Collections.Generic.IEqualityComparer<(long[] Numbers, bool More, long Last)>
    {
        public bool Equals((long[] Numbers, bool More, long Last) x, (long[] Numbers, bool More, long Last) y) => x.Numbers.SequenceEqual(y.Numbers) && x.More == y.More && x.Last == y.Last;

        public int GetHashCode((long[] Numbers, bool More, long Last) x) => x.Last.GetHashCode();
    }

    [Fact]
    public async Task Lists_page_through_every_conversation_once()
    {
        var customer = await Customer();
        for (var i = 0; i < 5; i++)
        {
            await Start(customer);
        }

        // Two with the very same time: the id decides.
        var same = DateTimeOffset.UtcNow;
        await Db(db => db.Set<Conversation>().Where(x => x.CustomerId == customer.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.LastMessageOn, same)));
        var seen = new System.Collections.Generic.List<long>();
        string cursor = null;
        do
        {
            var page = Ok(await Shop(x => x.GetList(customer.Id, cursor, 2)));
            seen.AddRange(page.Items.Select(x => x.Id));
            cursor = page.NextCursor;
        } while (cursor != null);

        Assert.Equal(5, seen.Count);
        Assert.Equal(5, seen.Distinct().Count());
        Refused(ChatErrors.InvalidRequest, await Shop(x => x.GetList(customer.Id, "abc", 2)));
    }

    [Fact]
    public async Task Outsiders_learn_nothing()
    {
        var (customer, agent) = (await Customer("Nguyễn Văn Bí Mật"), await Agent());
        var id = await Start(customer, "nội dung bí mật");
        var (viewer, colleague, nobody) = (await Staff(SupportPermissions.View), await Agent(), await Staff("orders.view"));

        // Waiting: number, time, status and version only, also for those who could take it.
        foreach (var staff in new[] { viewer, colleague })
        {
            var item = Ok(await Desk(x => x.GetList(staff.Id, ConversationScope.Waiting, null, null, 100))).Items.Single(x => x.Id == id);
            Assert.Equal(new ConversationListItem(id, ConversationStatus.Waiting, 1, item.CreatedOn, item.LastMessageOn), item);
            Refused(ChatErrors.NotFound, await Desk(x => x.Get(staff.Id, id)));
            Refused(ChatErrors.NotFound, await Chat(x => x.GetMessages(staff.Id, ParticipantKind.Agent, id, null, null, null)));
            Refused(ChatErrors.Forbidden, await Desk(x => x.GetList(staff.Id, ConversationScope.All, null, null, null)));
        }

        Refused(ChatErrors.Forbidden, await Desk(x => x.GetList(viewer.Id, ConversationScope.Mine, null, null, null)));
        Refused(ChatErrors.Forbidden, await Desk(x => x.Claim(viewer.Id, id, new ClaimConversationForm { ExpectedVersion = 1 })));
        Refused(ChatErrors.Forbidden, await Desk(x => x.GetAgents(viewer.Id)));
        Refused(ChatErrors.Forbidden, await Desk(x => x.GetList(nobody.Id, ConversationScope.Waiting, null, null, null)));
        Refused(ChatErrors.Forbidden, await Desk(x => x.Claim(nobody.Id, id, new ClaimConversationForm { ExpectedVersion = 1 })));

        Ok(await Desk(x => x.Claim(agent.Id, id, new ClaimConversationForm { ExpectedVersion = 1 })));
        var seller = await Db(async db =>
        {
            var user = await TestData.Customer(db);
            user.AccountType = AccountType.Vendor;
            await db.SaveChangesAsync();
            return user;
        });
        var (stranger, manager) = (await Customer(), await Manager());
        // Reading, joining, sending, typing and marking, for everybody it does not belong to; staff are no customers and the other way round.
        foreach (var (user, kind) in new[] { (stranger, ParticipantKind.Customer), (seller, ParticipantKind.Customer), (agent, ParticipantKind.Customer),
            (customer, ParticipantKind.Agent), (colleague, ParticipantKind.Agent), (viewer, ParticipantKind.Agent), (nobody, ParticipantKind.Agent) })
        {
            Refused(ChatErrors.NotFound, await Chat(x => x.GetMessages(user.Id, kind, id, null, null, null)));
            Refused(ChatErrors.NotFound, await Chat(x => x.Join(user.Id, kind, id)));
            Refused(ChatErrors.NotFound, await Chat(x => x.Send(user.Id, kind, id, Text("?"))));
            Refused(ChatErrors.NotFound, await Chat(x => x.SetTyping(user.Id, kind, id, true)));
            Refused(ChatErrors.NotFound, await Chat(x => x.MarkRead(user.Id, kind, id, 1)));
        }

        // The same answer for what is not there at all.
        Refused(ChatErrors.NotFound, await Chat(x => x.Join(stranger.Id, ParticipantKind.Customer, long.MaxValue)));

        // A manager reads along but neither writes nor leaves a trace of having read.
        Assert.Single(Ok(await Chat(x => x.GetMessages(manager.Id, ParticipantKind.Agent, id, null, null, null))).Items);
        Refused(ChatErrors.Forbidden, await Answer(manager, id, "Tôi trả lời thay"));
        Refused(ChatErrors.Forbidden, await Chat(x => x.MarkRead(manager.Id, ParticipantKind.Agent, id, 1)));
        Refused(ChatErrors.Forbidden, await Chat(x => x.SetTyping(manager.Id, ParticipantKind.Agent, id, true)));
        Refused(ChatErrors.Forbidden, await Desk(x => x.Claim(manager.Id, id, new ClaimConversationForm { ExpectedVersion = 3 })));
    }

    [Fact]
    public async Task Handing_over_takes_the_conversation_away_from_the_first()
    {
        var (customer, first, second) = (await Customer(), await Agent(), await Agent());
        var id = await Start(customer, first);
        Ok(await Answer(first, id, "Chào bạn"));
        Ok(await Desk(x => x.AddNote(first.Id, id, new ConversationNoteForm { Text = "Khách quen" })));
        var version = (await Row(id)).Version;
        Refused(ChatErrors.StaleVersion, await Desk(x => x.Transfer(first.Id, id, new TransferConversationForm { AgentId = second.Id, ExpectedVersion = version - 1 })));
        Refused(ChatErrors.AgentUnavailable, await Desk(x => x.Transfer(first.Id, id, new TransferConversationForm { AgentId = customer.Id, ExpectedVersion = version })));
        Refused(ChatErrors.NotFound, await Desk(x => x.Transfer(second.Id, id, new TransferConversationForm { AgentId = second.Id, ExpectedVersion = version })));

        // Whoever hands it over may not read it any more: the answer says no more than the waiting list would.
        var handed = Ok(await Desk(x => x.Transfer(first.Id, id, new TransferConversationForm { AgentId = second.Id, ExpectedVersion = version, Reason = "Hết ca" })));
        Assert.Equal((ConversationStatus.Active, null, null), (handed.Status, handed.CustomerName, handed.Preview));
        Refused(ChatErrors.NotFound, await Answer(first, id, "Còn tôi?"));
        Refused(ChatErrors.NotFound, await Chat(x => x.GetMessages(first.Id, ParticipantKind.Agent, id, null, null, null)));
        Refused(ChatErrors.NotFound, await Desk(x => x.Get(first.Id, id)));
        Refused(ChatErrors.NotFound, await Desk(x => x.GetNotes(first.Id, id, null, null)));

        // The colleague sees everything that was said, and the notes.
        Assert.Equal(2, Ok(await Chat(x => x.GetMessages(second.Id, ParticipantKind.Agent, id, null, null, null))).Items.Count);
        Assert.Equal("Khách quen", Assert.Single(Ok(await Desk(x => x.GetNotes(second.Id, id, null, null))).Items).Text);
        var detail = Ok(await Desk(x => x.Get(second.Id, id)));
        Assert.Equal((true, 2, "Hết ca"), (detail.CanWrite, detail.Assignments.Count, detail.Assignments[1].Reason));
        Ok(await Answer(second, id, "Mình hỗ trợ tiếp nhé"));
    }

    [Fact]
    public async Task Notes_stay_between_staff()
    {
        var (customer, agent) = (await Customer(), await Agent());
        var id = await Start(customer, agent);
        var before = Ok(await Shop(x => x.Get(customer.Id, id)));
        Ok(await Desk(x => x.AddNote(agent.Id, id, new ConversationNoteForm { Text = "GHI-CHU-RIENG" })));
        Refused(ChatErrors.InvalidMessage, await Desk(x => x.AddNote(agent.Id, id, new ConversationNoteForm { Text = "  " })));

        var after = Ok(await Shop(x => x.Get(customer.Id, id)));
        Assert.Equal(before, after);
        Assert.Equal(0, Ok(await Shop(x => x.GetSummary(customer.Id))).UnreadCount);
        var messages = Ok(await Chat(x => x.GetMessages(customer.Id, ParticipantKind.Customer, id, null, null, null)));
        Assert.DoesNotContain("GHI-CHU-RIENG", System.Text.Json.JsonSerializer.Serialize(messages));
        Assert.DoesNotContain("GHI-CHU", Ok(await Desk(x => x.GetList(agent.Id, ConversationScope.Mine, null, null, null))).Items.Single(x => x.Id == id).Preview);
        Assert.Equal(1, (await Row(id)).LastSeq);
    }

    [Fact]
    public async Task Cards_show_what_the_server_says_and_only_to_their_owner()
    {
        var (customer, guest, other) = (await Customer(), await Guest(), await Customer());
        var (order, part, product, variant, hidden) = await Factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var placed = await BackOfficeOrderData.Order(db, 300_000, status: OrderStatus.New);
            placed.CustomerId = customer.Id;
            var sellers = await BackOfficeOrderData.Order(db, 300_000, status: OrderStatus.New, parentId: placed.Id);
            sellers.CustomerId = customer.Id;
            var (parent, variants) = await TestData.ProductWithVariants(db, 90_000, false, TestData.Unique("v"));
            var unpublished = await TestData.Product(db, 1);
            unpublished.IsPublished = false;
            await db.SaveChangesAsync();
            return (placed.Id, sellers.Id, parent, variants[0], unpublished);
        });
        static StartConversationInput Ask(ChatMessageType type, long? reference) =>
            new() { ClientRequestId = Guid.NewGuid(), FirstMessage = new SendMessageInput { ClientMessageId = Guid.NewGuid(), Type = type, ReferenceId = reference, Text = "Hỏi về cái này" } };

        var card = Ok(await Chat(x => x.Start(guest.Id, Ask(ChatMessageType.Product, product.Id)))).Message.Context;
        Assert.Equal((product.Id, product.Name, product.Slug), (card.ReferenceId, card.Title, card.Slug));
        // A variant without a page of its own is its product.
        Assert.Equal(product.Id, Ok(await Chat(x => x.Start(guest.Id, Ask(ChatMessageType.Product, variant.Id)))).Message.Context.ReferenceId);
        Refused(ChatErrors.CardUnavailable, await Chat(x => x.Start(guest.Id, Ask(ChatMessageType.Product, hidden.Id))));

        var own = Ok(await Chat(x => x.Start(customer.Id, Ask(ChatMessageType.Order, order)))).Message.Context;
        Assert.Equal((order, $"#{order}", (int?)OrderStatus.New), (own.ReferenceId, own.Title, own.OrderStatus));
        Refused(ChatErrors.CardUnavailable, await Chat(x => x.Start(customer.Id, Ask(ChatMessageType.Order, part))));
        Refused(ChatErrors.CardUnavailable, await Chat(x => x.Start(other.Id, Ask(ChatMessageType.Order, order))));
        Refused(ChatErrors.CardUnavailable, await Chat(x => x.Start(guest.Id, Ask(ChatMessageType.Order, order))));
        Refused(ChatErrors.InvalidRequest, await Chat(x => x.Start(customer.Id, Ask(ChatMessageType.Order, null))));
        Refused(ChatErrors.InvalidRequest, await Chat(x => x.Start(customer.Id, Ask(ChatMessageType.Text, 5))));
        // Nothing was left behind by the refused ones.
        Assert.Empty(Ok(await Shop(x => x.GetList(other.Id, null, null))).Items);

        // Staff answer with text.
        var agent = await Agent();
        var id = await Start(customer, agent);
        Refused(ChatErrors.CardUnavailable, await Chat(x => x.Send(agent.Id, ParticipantKind.Agent, id, Ask(ChatMessageType.Product, product.Id).FirstMessage)));
    }

    [Fact]
    public async Task Reading_only_goes_forward()
    {
        var (customer, agent) = (await Customer(), await Agent());
        var id = await Start(customer, agent);
        for (var i = 0; i < 11; i++)
        {
            Ok(await Answer(agent, id, $"trả lời {i}"));
        }

        async Task<VibeCommerce.Infrastructure.Result<ChatReadVm>> Read(long seq) => await Chat(x => x.MarkRead(customer.Id, ParticipantKind.Customer, id, seq));
        Assert.Equal(11, Ok(await Shop(x => x.GetSummary(customer.Id))).UnreadCount);
        Assert.Equal(10, Ok(await Read(10)).LastReadSeq);
        Assert.Equal(10, Ok(await Read(7)).LastReadSeq);
        Refused(ChatErrors.InvalidRequest, await Read(13));
        Refused(ChatErrors.InvalidRequest, await Read(-1));
        Assert.Equal((10, 2), (Ok(await Shop(x => x.Get(customer.Id, id))).LastReadSeq, Ok(await Shop(x => x.Get(customer.Id, id))).UnreadCount));
        Assert.Equal(10, Ok(await Desk(x => x.Get(agent.Id, id))).PeerReadSeq);

        // The customer's message is unread for staff until they read it.
        Assert.Equal(1, Ok(await Desk(x => x.Get(agent.Id, id))).UnreadCount);
        Ok(await Chat(x => x.MarkRead(agent.Id, ParticipantKind.Agent, id, 1)));
        Assert.Equal(0, Ok(await Desk(x => x.GetList(agent.Id, ConversationScope.Mine, null, null, null))).Items.Single(x => x.Id == id).UnreadCount);
        Assert.Equal(1, Ok(await Shop(x => x.Get(customer.Id, id))).PeerReadSeq);
    }

    [Fact]
    public async Task The_status_follows_what_happens()
    {
        var (customer, agent, manager) = (await Customer(), await Agent(), await Manager());
        var id = await Start(customer, agent);
        async Task<VibeCommerce.Infrastructure.Result<ConversationListItem>> Set(User staff, ConversationStatus status)
        {
            var version = (await Row(id)).Version;
            return await Desk(x => x.ChangeStatus(staff.Id, id, new ConversationStatusForm { Status = status, ExpectedVersion = version }));
        }

        Assert.Null((await Row(id)).FirstResponseOn);
        Ok(await Answer(agent, id, "Chào bạn"));
        var responded = (await Row(id)).FirstResponseOn;
        Assert.NotNull(responded);
        Refused(ChatErrors.InvalidTransition, await Set(agent, ConversationStatus.Closed));
        Refused(ChatErrors.InvalidTransition, await Set(agent, ConversationStatus.Waiting));

        Ok(await Set(agent, ConversationStatus.Pending));
        Ok(await Say(customer, id, "Đây ạ"));
        Assert.Equal(ConversationStatus.Active, (await Row(id)).Status);
        Ok(await Set(agent, ConversationStatus.Pending));
        Ok(await Answer(agent, id, "Nhắc lại"));
        Assert.Equal((ConversationStatus.Active, responded), ((await Row(id)).Status, (await Row(id)).FirstResponseOn));

        // Resolved: the same person goes on while they can.
        Ok(await Set(agent, ConversationStatus.Resolved));
        Ok(await Say(customer, id, "À còn nữa"));
        Assert.Equal((ConversationStatus.Active, (long?)agent.Id), ((await Row(id)).Status, (await Row(id)).AssignedAgentId));
        Ok(await Set(agent, ConversationStatus.Resolved));
        await Db(db => db.Set<User>().Where(x => x.Id == agent.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsActive, false)));
        Ok(await Say(customer, id, "Còn ai không?"));
        Assert.Equal((ConversationStatus.Waiting, null), ((await Row(id)).Status, (await Row(id)).AssignedAgentId));

        var second = await Agent();
        var waiting = (await Row(id)).Version;
        Ok(await Desk(x => x.Transfer(manager.Id, id, new TransferConversationForm { AgentId = second.Id, ExpectedVersion = waiting })));
        Assert.Equal((ConversationStatus.Active, (long?)second.Id), ((await Row(id)).Status, (await Row(id)).AssignedAgentId));
        Ok(await Set(second, ConversationStatus.Resolved));
        Ok(await Set(second, ConversationStatus.Closed));
        Assert.NotNull((await Row(id)).ClosedOn);
        Refused(ChatErrors.Closed, await Say(customer, id, "Mở lại đi"));
        Refused(ChatErrors.Closed, await Answer(second, id, "Đóng rồi"));
        Refused(ChatErrors.InvalidTransition, await Set(second, ConversationStatus.Waiting));
        Ok(await Set(manager, ConversationStatus.Waiting));
        var reopened = await Row(id);
        Assert.Equal((ConversationStatus.Waiting, null, null), (reopened.Status, reopened.AssignedAgentId, reopened.ClosedOn));
        Ok(await Say(customer, id, "Cảm ơn"));
    }

    [Fact]
    public async Task Limits_and_the_switch_hold_for_everybody()
    {
        var customer = await Customer();
        var id = await Start(customer);
        Refused(ChatErrors.InvalidMessage, await Say(customer, id, " \n "));
        Refused(ChatErrors.InvalidMessage, await Say(customer, id, new string('a', 4001)));
        Ok(await Say(customer, id, new string('ă', 4000)));
        Refused(ChatErrors.InvalidRequest, await Chat(x => x.Send(customer.Id, ParticipantKind.Customer, id, new SendMessageInput { Text = "thiếu mã" })));

        await Set(("Chat.MessagesPerMinute", "3"), ("Chat.NewConversationsPerMinute", "2"));
        var sent = new System.Collections.Generic.List<string>();
        for (var i = 0; i < 5; i++)
        {
            sent.Add((await Say(customer, id, "nhanh")).Error);
        }

        Assert.Equal([null, null, null, ChatErrors.RateLimited, ChatErrors.RateLimited], sent);
        var ip = TestData.Unique("ip");
        Assert.Equal([null, null, ChatErrors.RateLimited], await Chat(x => Task.FromResult(Enumerable.Range(0, 3).Select(_ => x.CheckStart(First(), ip)).ToArray())));

        await Set(("Chat.Enabled", "false"));
        Refused(ChatErrors.Disabled, await Say(customer, id, "tắt"));
        Refused(ChatErrors.Disabled, await Chat(x => x.Start(customer.Id, First())));
        Refused(ChatErrors.Disabled, await Chat(x => x.Join(customer.Id, ParticipantKind.Customer, id)));
        Refused(ChatErrors.Disabled, await Shop(x => x.GetSummary(customer.Id)));
        Refused(ChatErrors.Disabled, await Shop(x => x.GetList(customer.Id, null, null)));
        var agent = await Agent();
        Refused(ChatErrors.Disabled, await Desk(x => x.GetList(agent.Id, ConversationScope.Waiting, null, null, null)));
        Refused(ChatErrors.Disabled, await Desk(x => x.Claim(agent.Id, id, new ClaimConversationForm { ExpectedVersion = 1 })));
    }
}
