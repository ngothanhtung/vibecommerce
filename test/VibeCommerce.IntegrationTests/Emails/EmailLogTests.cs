using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using VibeCommerce.Infrastructure;
using VibeCommerce.IntegrationTests.BackOffice;
using VibeCommerce.Module.Core.BackOffice.Services;
using VibeCommerce.Module.Core.BackOffice.ViewModels;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.Emails;

/// <summary>The email log of the back office: what staff see and what they may do from which state (M13, M14, part of M07 and M10).</summary>
[Collection(PosCollection.Name)]
public class EmailLogTests(PosApiFactory factory) : EmailTests(factory)
{
    private static EmailJobActionForm Form(string reason = "Khách báo chưa nhận", Guid? requestId = null) => new() { RequestId = requestId ?? Guid.NewGuid(), Reason = reason };

    private Task<T> Service<T>(Func<IEmailJobAdminService, Task<T>> action) => Factory.InScope(services => action(services.New<EmailJobAdminService>()));

    private async Task<long> In(EmailJobStatus status)
    {
        var id = (await Enqueue()).Id;
        await Db(db => db.Set<EmailJob>().Where(x => x.Id == id).ExecuteUpdateAsync(s => s.SetProperty(x => x.Status, status)));
        return id;
    }

    private Task<List<EmailJobAction>> Actions(long id) => Db(db => db.Set<EmailJobAction>().AsNoTracking().Where(x => x.JobId == id).OrderBy(x => x.Id).ToListAsync());

    [Fact]
    public async Task The_list_finds_emails_by_state_kind_time_and_number()
    {
        var failed = await In(EmailJobStatus.Failed);
        var waiting = await In(EmailJobStatus.Pending);

        await Factory.InScope(services =>
        {
            var service = services.New<EmailJobAdminService>();
            long[] Ids(string name, object value) => [.. service.GetGrid(BackOfficeServices.Grid(name, value)).Items.Select(x => x.Id)];
            Assert.Equal([failed], Ids("Status", new[] { (int)EmailJobStatus.Failed }));
            Assert.Equal([waiting, failed], Ids("Type", new[] { EmailTypes.PaymentSucceeded }));
            Assert.Empty(Ids("Type", new[] { EmailTypes.OrderPlaced }));
            Assert.Equal([waiting, failed], Ids("Lane", new[] { (int)EmailLane.Transactional }));
            Assert.Empty(Ids("Lane", new[] { (int)EmailLane.Critical }));
            Assert.Equal([waiting, failed], Ids("Created", "today"));
            Assert.Empty(Ids("Created", "2020-01-01..2020-01-02"));
            Assert.Equal([waiting], Ids("Search", $"#{waiting}"));
            Assert.Empty(Ids("Search", "buyer@example.test"));
            Assert.All(service.GetGrid(BackOfficeServices.Grid("Search", "")).Items, x => Assert.Equal("b***@example.test", x.Recipient));
            return Task.CompletedTask;
        });
        var summary = await Service(x => x.GetSummary());
        Assert.Equal((1, 1, 0, true, true), (summary.Waiting, summary.Due, summary.Unknown, summary.WorkerEnabled, summary.IsConfigured));
        Assert.NotNull(summary.OldestDueOn);
    }

    /// <summary>M13</summary>
    [Fact]
    public async Task An_unknown_id_is_not_found()
    {
        const long NoSuch = 999_999_999;
        Assert.Null(await Service(x => x.Get(NoSuch)));
        Assert.Equal(ResultErrors.NotFound, (await Service(x => x.Retry(NoSuch, Form()))).Error);
        Assert.Equal(ResultErrors.NotFound, (await Service(x => x.Cancel(NoSuch, Form()))).Error);
        Assert.Equal(ResultErrors.NotFound, (await Service(x => x.Resend(NoSuch, Form()))).Error);
        Assert.Equal(ResultErrors.NotFound, (await Service(x => x.Reconcile(NoSuch, new EmailJobReconcileForm { RequestId = Guid.NewGuid(), Reason = "r", Evidence = "e" }))).Error);
    }

    [Fact]
    public async Task Each_action_needs_its_state_and_a_reason()
    {
        foreach (var status in Enum.GetValues<EmailJobStatus>().Where(x => x is not (EmailJobStatus.Claimed or EmailJobStatus.Sending)))
        {
            var detail = await Service(x => x.Get(In(status).Result));
            Assert.Equal((status is EmailJobStatus.Failed, status is EmailJobStatus.Pending or EmailJobStatus.Retrying, status is EmailJobStatus.Unknown, status is EmailJobStatus.Accepted),
                (detail.CanRetry, detail.CanCancel, detail.CanReconcile, detail.CanResend));

            var id = detail.Job.Id;
            Assert.Equal(EmailJobAdminService.NeedsReason, (await Service(x => x.Cancel(id, Form(" ")))).Error);
            Assert.Equal(EmailJobAdminService.NeedsRequestId, (await Service(x => x.Cancel(id, Form(requestId: Guid.Empty)))).Error);
            Assert.Empty(await Actions(id));

            foreach (var (allowed, act) in new (bool, Func<IEmailJobAdminService, Task<Result<EmailJobActionResult>>>)[]
            {
                (detail.CanRetry, x => x.Retry(id, Form())), (detail.CanCancel, x => x.Cancel(id, Form())), (detail.CanResend, x => x.Resend(id, Form())),
                (detail.CanReconcile, x => x.Reconcile(id, new EmailJobReconcileForm { RequestId = Guid.NewGuid(), Reason = "r", Evidence = "e" }))
            })
            {
                if (!allowed)
                {
                    Assert.Equal(ResultErrors.Conflict, (await Service(act)).Error);
                }
            }

            Assert.Equal((status, 0), ((await Job(id)).Status, (await Actions(id)).Count));
        }
    }

    [Fact]
    public async Task A_failed_email_gets_one_more_attempt_and_keeps_its_history()
    {
        Smtp.Answer(SmtpAnswer.NoSuchMailbox, SmtpAnswer.Busy);
        var id = (await Enqueue()).Id;
        await Run();
        Assert.Equal(EmailJobStatus.Failed, (await Job(id)).Status);

        Assert.True((await Service(x => x.Retry(id, Form("Đã sửa hộp thư")))).Success);
        Assert.Equal(EmailJobStatus.Retrying, (await Job(id)).Status);
        await Run();
        // Only one more, also for an error that would normally be tried again.
        Assert.Equal((EmailJobStatus.Failed, 2), ((await Job(id)).Status, (await Job(id)).Attempts.Count));
        Assert.True((await Service(x => x.Retry(id, Form("Lần nữa")))).Success);
        await Run();

        var detail = await Service(x => x.Get(id));
        Assert.Equal((EmailJobStatus.Accepted, 3), (detail.Job.Status, detail.Attempts.Count));
        Assert.Equal(["retry", "retry"], detail.Actions.Select(x => x.Action));
        Assert.Equal("Đã sửa hộp thư", detail.Actions[0].Reason);
        Assert.False(string.IsNullOrEmpty(detail.Actions[0].Actor));
    }

    /// <summary>M07</summary>
    [Fact]
    public async Task An_unknown_result_is_settled_by_a_person_with_evidence()
    {
        Smtp.Answer(SmtpAnswer.HangUpAfterContent, SmtpAnswer.HangUpAfterContent);
        var (arrived, lost) = ((await Enqueue()).Id, (await Enqueue()).Id);
        await Run();

        EmailJobReconcileForm Settle(bool accepted, string evidence) => new() { RequestId = Guid.NewGuid(), Reason = "Đối soát", Accepted = accepted, Evidence = evidence };
        Assert.Equal(EmailJobAdminService.NeedsEvidence, (await Service(x => x.Reconcile(arrived, Settle(true, " ")))).Error);
        Assert.True((await Service(x => x.Reconcile(arrived, Settle(true, "Log máy chủ: queued, buyer@example.test")))).Success);
        Assert.True((await Service(x => x.Reconcile(lost, Settle(false, "Không có trong log")))).Success);

        Assert.Equal((EmailJobStatus.Accepted, EmailJobStatus.Failed), ((await Job(arrived)).Status, (await Job(lost)).Status));
        Assert.NotNull((await Job(arrived)).AcceptedOn);
        // Addresses people paste into notes are masked too; what happened back then stays as it was.
        var detail = await Service(x => x.Get(arrived));
        Assert.Equal("Log máy chủ: queued, b***@example.test", detail.Actions.Single().Evidence);
        Assert.Equal(EmailAttemptOutcome.Unknown, detail.Attempts.Single().Outcome);
        // Not arrived: now it may be sent again.
        Assert.True((await Service(x => x.Retry(lost, Form()))).Success);
        await Run();
        Assert.Equal((EmailJobStatus.Accepted, 3), ((await Job(lost)).Status, Smtp.Received.Count));
    }

    /// <summary>M14</summary>
    [Fact]
    public async Task Sending_again_twice_makes_one_copy()
    {
        var id = (await Enqueue()).Id;
        await Run();
        var request = Guid.NewGuid();

        var answers = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Service(x => x.Resend(id, Form(requestId: request)))));

        var copy = Assert.Single(answers.Select(x => x.Value.JobId).Distinct());
        Assert.Equal((id, EmailJobStatus.Pending, 0), ((await Job(copy)).ParentId, (await Job(copy)).Status, (await Job(copy)).AttemptCount));
        Assert.Equal(copy, Assert.Single(await Actions(id)).NewJobId);
        // The same request with other words is a mistake, not the same request.
        Assert.Equal(ResultErrors.Conflict, (await Service(x => x.Resend(id, Form("khác", request)))).Error);
        // Somebody else with the same idea.
        Assert.Equal(EmailJobAdminService.AlreadyWaiting, (await Service(x => x.Resend(id, Form()))).Error);
        await Run();
        Assert.Equal(2, Smtp.To("buyer@example.test").Count());
        Assert.True((await Service(x => x.Resend(id, Form()))).Success);
        Assert.Equal(2, (await Actions(id)).Count);
    }

    /// <summary>M14</summary>
    [Fact]
    public async Task Retry_and_cancel_at_once_leave_a_state_that_matches_the_history()
    {
        for (var round = 0; round < 10; round++)
        {
            var id = await In(EmailJobStatus.Failed);
            var results = await Task.WhenAll(Service(x => x.Retry(id, Form())), Service(x => x.Cancel(id, Form())), Service(x => x.Retry(id, Form())));

            var actions = (await Actions(id)).Select(x => x.Action).ToList();
            Assert.Equal(results.Count(x => x.Success), actions.Count);
            Assert.Equal(actions.Contains("cancel") ? ["retry", "cancel"] : ["retry"], actions);
            Assert.Equal(actions.Contains("cancel") ? EmailJobStatus.Canceled : EmailJobStatus.Retrying, (await Job(id)).Status);
        }
    }

    [Fact]
    public async Task A_canceled_email_is_not_sent_and_one_being_sent_cannot_be_canceled()
    {
        var canceled = (await Enqueue()).Id;
        var worker = Worker();
        Assert.True((await Service(x => x.Cancel(canceled, Form()))).Success);
        Assert.Empty(await worker.Claim(EmailLane.Transactional, 10));

        var claimed = (await Enqueue()).Id;
        var lease = Assert.Single(await worker.Claim(EmailLane.Transactional, 10));
        Assert.Equal(ResultErrors.Conflict, (await Service(x => x.Cancel(claimed, Form()))).Error);
        await worker.Send(lease);
        Assert.Single(Smtp.Received);
    }

    [Fact]
    public async Task An_email_whose_content_was_deleted_cannot_be_sent_again()
    {
        var id = await In(EmailJobStatus.Accepted);
        await Db(db => db.Set<EmailJob>().Where(x => x.Id == id).ExecuteUpdateAsync(s => s.SetProperty(x => x.Payload, (string)null).SetProperty(x => x.RecipientEmail, (string)null)));
        Assert.Equal(EmailJobAdminService.ContentGone, (await Service(x => x.Resend(id, Form()))).Error);
        Assert.Equal((EmailPrivacy.Unknown, false), ((await Service(x => x.Get(id))).Job.Recipient, (await Service(x => x.Get(id))).CanResend));
    }
}
