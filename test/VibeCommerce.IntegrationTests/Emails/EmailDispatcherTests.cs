using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using Xunit;

namespace VibeCommerce.IntegrationTests.Emails;

/// <summary>Sending: no email twice by itself, none forgotten, whatever the mail server or a worker does (M05 – M12).</summary>
[Collection(PosCollection.Name)]
public class EmailDispatcherTests(PosApiFactory factory) : EmailTests(factory)
{
    /// <summary>M05</summary>
    [Fact]
    public async Task Two_workers_share_a_hundred_emails_and_send_each_once()
    {
        for (var i = 0; i < 100; i++)
        {
            await Enqueue(email: $"b{i}@example.test");
        }

        var leases = new ConcurrentQueue<EmailLease>();
        async Task Work(EmailDispatcher worker)
        {
            while (await worker.Claim(EmailLane.Transactional, 5) is { Count: > 0 } claimed)
            {
                foreach (var lease in claimed)
                {
                    leases.Enqueue(lease);
                }

                await Task.WhenAll(claimed.Select(worker.Send));
            }
        }

        var (one, two) = (Worker(), Worker());
        await Task.WhenAll(Work(one), Work(two), Work(one), Work(two));

        Assert.Equal(100, leases.Select(x => x.JobId).Distinct().Count());
        Assert.Equal(100, leases.Count);
        Assert.Equal(100, Smtp.Received.Select(x => x.To.Mailboxes.Single().Address).Distinct().Count());
        Assert.Equal(100, Smtp.Received.Count);
        var jobs = await Db(db => db.Set<EmailJob>().AsNoTracking().Include(x => x.Attempts).ToListAsync());
        Assert.All(jobs, x => Assert.Equal((EmailJobStatus.Accepted, 1, 1), (x.Status, x.AttemptCount, x.Attempts.Count)));
        Assert.Equal(2, jobs.Select(x => x.Attempts.Single().WorkerId).Distinct().Count());
    }

    /// <summary>M06</summary>
    [Fact]
    public async Task What_a_dead_worker_had_claimed_is_sent_by_another()
    {
        var id = (await Enqueue()).Id;
        var (dead, alive) = (Worker(), Worker());
        var lease = Assert.Single(await dead.Claim(EmailLane.Transactional, 5));
        await alive.Recover();
        Assert.Equal(EmailJobStatus.Claimed, (await Job(id)).Status);

        await LeaseEnds(id);
        await alive.Recover();
        Assert.Equal((EmailJobStatus.Retrying, 0, null), ((await Job(id)).Status, (await Job(id)).AttemptCount, (await Job(id)).LeaseToken));

        // The dead one wakes up: its lease is worth nothing, before and after somebody else has the email.
        await dead.Send(lease);
        var again = Assert.Single(await alive.Claim(EmailLane.Transactional, 5));
        await dead.Send(lease);
        Assert.Equal(0, Smtp.Connections);
        await alive.Send(again);
        Assert.Equal(EmailJobStatus.Accepted, (await Job(id)).Status);
        Assert.Single(Smtp.Received);
    }

    /// <summary>M06: the lease ended, but nobody noticed yet.</summary>
    [Fact]
    public async Task An_ended_lease_cannot_start_sending()
    {
        var id = (await Enqueue()).Id;
        var worker = Worker();
        var lease = Assert.Single(await worker.Claim(EmailLane.Transactional, 5));
        await LeaseEnds(id);
        await worker.Send(lease);
        Assert.Equal((0, EmailJobStatus.Claimed), (Smtp.Connections, (await Job(id)).Status));
    }

    /// <summary>M07</summary>
    [Fact]
    public async Task A_connection_lost_after_the_content_is_never_tried_again()
    {
        var id = (await Enqueue()).Id;
        Smtp.Answer(SmtpAnswer.HangUpAfterContent);
        await Run();
        var job = await Job(id);
        Assert.Equal((EmailJobStatus.Unknown, "smtp-connection-lost", EmailAttemptOutcome.Unknown), (job.Status, job.LastErrorCode, job.Attempts.Single().Outcome));

        await Due(id);
        await Worker().Recover();
        await Run();
        Assert.Single(Smtp.Received);
        Assert.True(await Db(db => db.Set<StaffNotification>().AnyAsync(x => x.Kind == StaffNotificationKinds.EmailProblem && x.EntityId == (long)EmailProblem.UnknownResult)));
    }

    /// <summary>M07</summary>
    [Fact]
    public async Task A_worker_that_died_while_sending_leaves_an_unknown_result()
    {
        var id = (await Enqueue()).Id;
        Smtp.Delay = TimeSpan.FromSeconds(1);
        var worker = Worker();
        var lease = Assert.Single(await worker.Claim(EmailLane.Transactional, 5));
        var sending = worker.Send(lease);
        while (Smtp.Received.IsEmpty)
        {
            await Task.Delay(20);
        }

        await LeaseEnds(id);
        await Worker().Recover();
        var job = await Job(id);
        Assert.Equal((EmailJobStatus.Unknown, "worker-lost", EmailAttemptOutcome.Unknown), (job.Status, job.LastErrorCode, job.Attempts.Single().Outcome));

        // Its answer comes after the job was given up: it does not overwrite what staff may be looking into.
        await sending;
        Assert.Equal(EmailJobStatus.Unknown, (await Job(id)).Status);
        Assert.Contains(Log.Lines, x => x.Contains("came too late"));
    }

    /// <summary>M08</summary>
    [Fact]
    public async Task A_busy_mail_server_gets_the_email_again_when_it_is_time()
    {
        var id = (await Enqueue()).Id;
        Smtp.Answer(SmtpAnswer.Busy);
        await Run();
        var job = await Job(id);
        Assert.Equal((EmailJobStatus.Retrying, "smtp-451"), (job.Status, job.LastErrorCode));
        Assert.InRange(job.AvailableOn, DateTimeOffset.UtcNow.AddSeconds(5), DateTimeOffset.UtcNow.AddSeconds(12));

        await Run();
        Assert.Single(Smtp.Received);
        await Due(id);
        await Run();
        job = await Job(id);
        Assert.Equal((EmailJobStatus.Accepted, 2, null), (job.Status, job.AttemptCount, job.LastErrorCode));
        Assert.Equal([EmailAttemptOutcome.Retry, EmailAttemptOutcome.Accepted], job.Attempts.Select(x => x.Outcome));
        Assert.NotNull(job.AcceptedOn);

        await Due(id);
        await Run();
        Assert.Equal(2, Smtp.Received.Count);
    }

    /// <summary>M09</summary>
    [Fact]
    public async Task Trying_ends_after_six_times_and_at_once_when_the_mailbox_does_not_exist()
    {
        var busy = (await Enqueue()).Id;
        Smtp.Default = SmtpAnswer.Busy;
        for (var i = 0; i < 8; i++)
        {
            await Due(busy);
            await Run();
        }

        var job = await Job(busy);
        Assert.Equal((EmailJobStatus.Failed, 6, 6), (job.Status, job.AttemptCount, Smtp.Received.Count));

        Smtp.Default = SmtpAnswer.NoSuchMailbox;
        var wrong = (await Enqueue(email: "gone@example.test")).Id;
        await Run();
        job = await Job(wrong);
        Assert.Equal((EmailJobStatus.Failed, 1, "smtp-550"), (job.Status, job.AttemptCount, job.LastErrorCode));
        // M15: the server quoted the address.
        Assert.Contains("g***@example.test", job.Attempts.Single().SafeDetail);
        Assert.DoesNotContain("gone@", job.Attempts.Single().SafeDetail);
        Assert.DoesNotContain(Log.Lines, x => x.Contains("gone@") || x.Contains("buyer@"));
    }

    [Fact]
    public async Task An_accepted_email_stays_accepted_when_the_goodbye_fails()
    {
        var id = (await Enqueue()).Id;
        Smtp.Answer(SmtpAnswer.AcceptAndHangUp);
        await Run();
        Assert.Equal(EmailJobStatus.Accepted, (await Job(id)).Status);
    }

    [Fact]
    public async Task A_mail_server_that_is_down_is_tried_again()
    {
        var id = (await Enqueue()).Id;
        Smtp.Dispose();
        await Run();
        var job = await Job(id);
        Assert.Equal((EmailJobStatus.Retrying, "smtp-connection"), (job.Status, job.LastErrorCode));
    }

    [Fact]
    public async Task A_refused_password_pauses_sending_and_tells_staff()
    {
        Smtp.Password = "right";
        await Set(("SmtpUsername", "shop"), ("SmtpPassword", "wrong-secret"));
        var id = (await Enqueue()).Id;
        var state = new EmailWorkerState();
        await Run(Worker(state: state));
        var job = await Job(id);
        Assert.Equal((EmailJobStatus.Retrying, "smtp-authentication"), (job.Status, job.LastErrorCode));
        Assert.True(state.IsPaused(DateTimeOffset.UtcNow.AddMinutes(4)));
        Assert.False(state.IsPaused(DateTimeOffset.UtcNow.AddMinutes(6)));
        Assert.True(await Db(db => db.Set<StaffNotification>().AnyAsync(x => x.Kind == StaffNotificationKinds.EmailProblem && x.EntityId == (long)EmailProblem.NotAuthenticated)));
        Assert.DoesNotContain(Log.Lines, x => x.Contains("wrong-secret"));

        await Set(("SmtpPassword", "right"));
        await Due(id);
        await Run();
        Assert.Equal(EmailJobStatus.Accepted, (await Job(id)).Status);
    }

    [Fact]
    public async Task An_email_whose_data_cannot_be_read_fails_without_calling_the_mail_server()
    {
        var id = (await Enqueue()).Id;
        await Db(db => db.Set<EmailJob>().Where(x => x.Id == id).ExecuteUpdateAsync(s => s.SetProperty(x => x.Payload, "{\"OrderId\":\"buyer@example.test\"")));
        await Run();
        Assert.Equal((EmailJobStatus.Failed, "template-failed", 0), ((await Job(id)).Status, (await Job(id)).LastErrorCode, Smtp.Connections));
        Assert.DoesNotContain(Log.Lines, x => x.Contains("buyer@"));
    }

    private EmailDispatchBackgroundService Service(EmailWorkerOptions options, EmailWorkerState state) => new(Worker(options, state), state,
        Factory.Services.GetRequiredService<IServiceScopeFactory>(), Factory.Services.GetRequiredService<IConfiguration>(), Options.Create(options), Log.For<EmailDispatchBackgroundService>());

    private static async Task Until(Func<Task<bool>> condition, int seconds = 20)
    {
        var watch = Stopwatch.StartNew();
        while (!await condition())
        {
            Assert.True(watch.Elapsed < TimeSpan.FromSeconds(seconds), "Took too long.");
            await Task.Delay(50);
        }
    }

    /// <summary>M11</summary>
    [Fact]
    public async Task A_critical_email_overtakes_a_pile_and_the_limit_holds()
    {
        await Set(("Emails.MaxPerMinute", "10"));
        for (var i = 0; i < 30; i++)
        {
            await Enqueue(email: $"b{i}@example.test");
        }

        Smtp.Delay = TimeSpan.FromMilliseconds(100);
        var service = Service(new EmailWorkerOptions { CriticalPollMs = 50, IdlePollMs = 50 }, new EmailWorkerState());
        await service.StartAsync(default);
        // Eight of the ten are for everything else, then only critical ones may go.
        await Until(() => Task.FromResult(Smtp.Received.Count >= 8));
        var urgent = (await Enqueue(email: "urgent@example.test")).Id;
        await Db(db => db.Set<EmailJob>().Where(x => x.Id == urgent).ExecuteUpdateAsync(s => s.SetProperty(x => x.Lane, EmailLane.Critical)));
        await Until(async () => (await Job(urgent)).Status == EmailJobStatus.Accepted);
        await Task.Delay(500);
        await service.StopAsync(default);

        Assert.Equal(9, Smtp.Received.Count);
        Assert.InRange(Smtp.MostAtOnce, 1, 5);
    }

    [Fact]
    public async Task Stopping_waits_for_what_is_being_sent_and_takes_nothing_more()
    {
        for (var i = 0; i < 6; i++)
        {
            await Enqueue();
        }

        Smtp.Delay = TimeSpan.FromMilliseconds(600);
        var service = Service(new EmailWorkerOptions { IdlePollMs = 50 }, new EmailWorkerState());
        await service.StartAsync(default);
        await Until(() => Task.FromResult(!Smtp.Received.IsEmpty));
        await service.StopAsync(default);

        var jobs = await Jobs(EmailTypes.PaymentSucceeded);
        Assert.Equal(3, jobs.Count(x => x.Status == EmailJobStatus.Accepted));
        Assert.Equal(3, jobs.Count(x => x.Status == EmailJobStatus.Pending));
    }

    [Fact]
    public async Task Emails_wait_while_sending_is_off_or_no_mail_server_is_set_up()
    {
        await Set(("Emails.WorkerEnabled", "false"));
        var id = (await Enqueue()).Id;
        var service = Service(new EmailWorkerOptions { IdlePollMs = 50, RecoverySeconds = 1 }, new EmailWorkerState());
        await service.StartAsync(default);
        await Task.Delay(400);
        Assert.Equal((EmailJobStatus.Pending, 0), ((await Job(id)).Status, Smtp.Connections));

        await Set(("SmtpServer", ""), ("Emails.WorkerEnabled", "true"));
        await Until(() => Db(db => db.Set<StaffNotification>().AnyAsync(x => x.Kind == StaffNotificationKinds.EmailProblem && x.EntityId == (long)EmailProblem.NotConfigured)));
        Assert.Equal((EmailJobStatus.Pending, 0), ((await Job(id)).Status, (await Job(id)).AttemptCount));

        await Set(("SmtpServer", "127.0.0.1"));
        await Until(async () => (await Job(id)).Status == EmailJobStatus.Accepted);
        await service.StopAsync(default);
    }

    /// <summary>M12</summary>
    [Theory]
    [InlineData("vi-VN", "Đơn hàng #")]
    [InlineData("en-US", "Order #")]
    [InlineData("ja-JP", "注文")]
    [InlineData("ko-KR", "주문")]
    public async Task The_order_email_is_written_in_the_customers_language_with_the_data_of_then(string culture, string subject)
    {
        var (orderId, email) = await Factory.InScope(async services =>
        {
            var db = services.GetRequiredService<Module.Core.Data.VibeDbContext>();
            var customer = await TestData.Customer(db, "Nguyễn <b>Khách</b>");
            customer.Culture = culture;
            await db.SaveChangesAsync();
            var order = await PlaceOrder(services, customer);
            await db.Set<Module.Orders.Models.Order>().Where(x => x.Id == order.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.OrderTotal, 1));
            customer.FullName = "Changed later";
            await db.SaveChangesAsync();
            return (order.Id, customer.Email);
        });

        // Only enabled languages are used: the store's default one otherwise.
        var job = Assert.Single(await Jobs(EmailTypes.OrderPlaced));
        await Db(db => db.Set<EmailJob>().Where(x => x.Id == job.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.Locale, culture)));
        await Run();

        var message = Assert.Single(Smtp.To(email));
        Assert.Contains(subject, message.Subject);
        Assert.Contains(orderId.ToString(), message.Subject);
        Assert.Equal(("shop@store.test", "Cửa hàng", "help@store.test"),
            (message.From.Mailboxes.Single().Address, message.From.Mailboxes.Single().Name, message.ReplyTo.Mailboxes.Single().Address));
        Assert.Contains("Nguyễn &lt;b&gt;Khách&lt;/b&gt;", message.HtmlBody);
        Assert.Contains(new EmailCurrency("vi-VN", 0).Format(240_000), System.Net.WebUtility.HtmlDecode(message.HtmlBody));
        Assert.Contains("Nguyễn <b>Khách</b>", message.TextBody);
        Assert.Contains("240.000", message.TextBody);
    }
}
