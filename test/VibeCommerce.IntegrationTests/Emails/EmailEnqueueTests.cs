using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using VibeCommerce.IntegrationTests.BackOffice;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Orders.BackOffice.Services;
using VibeCommerce.Module.Orders.BackOffice.ViewModels;
using VibeCommerce.Module.Orders.Emails;
using VibeCommerce.Module.Orders.Models;
using Xunit;

namespace VibeCommerce.IntegrationTests.Emails;

/// <summary>An email is saved together with what it is about: M01 – M03, and which emails are written at all.</summary>
[Collection(PosCollection.Name)]
public class EmailEnqueueTests(PosApiFactory factory) : EmailTests(factory)
{
    /// <summary>M01</summary>
    [Fact]
    public async Task The_migration_writes_no_emails_for_orders_from_before()
    {
        // The name is made here: nothing typed by anyone gets into the SQL.
        var name = TestData.Unique("mig").Replace("-", "_");
#pragma warning disable EF1002
        await Db(db => db.Database.ExecuteSqlRawAsync($"CREATE DATABASE {name}"));
        await Factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            db.Database.SetConnectionString(new NpgsqlConnectionStringBuilder(Factory.ConnectionString) { Database = name, Pooling = false }.ConnectionString);
            try
            {
                var migrator = db.GetInfrastructure().GetRequiredService<IMigrator>();
                var all = db.Database.GetMigrations().ToList();
                await migrator.MigrateAsync(all[all.FindIndex(x => x.EndsWith("_EmailQueue")) - 1]);
                LocationSeed.Apply(db);
                var order = await BackOfficeOrderData.Order(db);

                await migrator.MigrateAsync();

                Assert.Equal(0, await db.Set<EmailJob>().CountAsync());
                Assert.Equal(100_000, (await TestData.Find<Order>(db, order.Id)).OrderTotal);
                // Ordering works on the migrated database, now with its email.
                var placed = await PlaceOrder(services);
                Assert.Equal(placed.Id, (await db.Set<EmailJob>().SingleAsync()).BusinessId);
            }
            finally
            {
                // The context goes back to the pool and is used by other tests.
                db.Database.SetConnectionString(Factory.ConnectionString);
            }
        });
        await Db(db => db.Database.ExecuteSqlRawAsync($"DROP DATABASE {name} WITH (FORCE)"));
#pragma warning restore EF1002
    }

    /// <summary>M02</summary>
    [Fact]
    public async Task An_order_is_saved_with_its_email_and_no_mail_server_is_needed()
    {
        var order = await Factory.InScope(services => PlaceOrder(services));

        var job = Assert.Single(await Jobs(EmailTypes.OrderPlaced));
        Assert.Equal(($"order:{order.Id}:placed:customer", EmailJobStatus.Pending, EmailLane.Transactional, "order", order.Id, order.CustomerId),
            (job.IdempotencyKey, job.Status, job.Lane, job.BusinessType, job.BusinessId.Value, job.RecipientUserId.Value));
        var data = Payload<OrderPlacedData>(job);
        Assert.Equal((240_000m, 2, false, "vi-VN"), (data.Total, data.Lines.Single().Quantity, data.AwaitingPayment, data.Currency.Culture));
        Assert.Equal(0, Smtp.Connections);
    }

    /// <summary>M03</summary>
    [Fact]
    public async Task An_order_that_is_rolled_back_leaves_no_email()
    {
        await Factory.InScope(async services =>
        {
            using var transaction = await services.GetRequiredService<VibeDbContext>().Database.BeginTransactionAsync();
            await PlaceOrder(services);
            await transaction.RollbackAsync();
        });

        Assert.Empty(await Jobs(EmailTypes.OrderPlaced));
        await Run();
        Assert.Equal(0, Smtp.Connections);
    }

    /// <summary>M03</summary>
    [Fact]
    public async Task An_email_that_cannot_be_saved_takes_the_order_with_it()
    {
        const string Table = "t_vibecommerce_core_email_jobs";
        var customer = await Db(db => TestData.Customer(db));
        await Db(db => db.Database.ExecuteSqlRawAsync($"ALTER TABLE {Table} ADD CONSTRAINT test_refuse CHECK (\"Type\" <> 'ORDER_PLACED')"));
        try
        {
            await Assert.ThrowsAnyAsync<PostgresException>(() => Factory.InScope(services => PlaceOrder(services, customer)));
        }
        finally
        {
            await Db(db => db.Database.ExecuteSqlRawAsync($"ALTER TABLE {Table} DROP CONSTRAINT test_refuse"));
        }

        Assert.False(await Db(db => db.Set<Order>().AnyAsync(x => x.CustomerId == customer.Id)));
    }

    /// <summary>M03</summary>
    [Fact]
    public async Task Nothing_is_queued_outside_a_transaction() =>
        await Assert.ThrowsAsync<InvalidOperationException>(() => Factory.InScope(services => services.GetRequiredService<IEmailQueue>()
            .Enqueue(new EmailRequest { Key = "k", Type = EmailTypes.OrderPlaced, RecipientEmail = "a@example.test", Data = new { } })));

    /// <summary>M04, the key's part; the payments are in LatePaymentTests.</summary>
    [Fact]
    public async Task The_same_key_is_the_same_email_and_never_another_one()
    {
        var first = await Enqueue("k:1");
        Assert.Equal(first.Id, (await Enqueue("k:1", "BUYER@example.test")).Id);
        await Assert.ThrowsAsync<EmailIdempotencyConflictException>(() => Enqueue("k:1", amount: 200));
        await Assert.ThrowsAsync<EmailIdempotencyConflictException>(() => Enqueue("k:1", "other@example.test"));

        // Two at once: the second waits for the first's transaction and then finds its email.
        var both = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Enqueue("k:2")));
        Assert.Single(both.Select(x => x.Id).Distinct());
        Assert.Equal(2, (await Jobs(EmailTypes.PaymentSucceeded)).Count);
    }

    [Theory]
    [InlineData("pos-1@pos.invalid")]
    [InlineData("1@guest.vibecommerce.com")]
    [InlineData("")]
    [InlineData(null)]
    [InlineData("not an address")]
    [InlineData("a@example.test\r\nBcc: b@example.test")]
    public async Task Nobody_to_write_to_means_no_email(string email)
    {
        Assert.Null(await Enqueue(email: email));
        Assert.Empty(await Jobs(EmailTypes.PaymentSucceeded));
    }

    [Fact]
    public void The_guest_address_rule_follows_the_address_guests_really_get() =>
        Assert.False(EmailQueue.CanReceive("x" + WorkContext.GuestEmailDomain));

    [Fact]
    public async Task The_store_can_turn_the_order_email_off()
    {
        await Set(("Emails.Enabled.ORDER_PLACED", "false"));
        await Factory.InScope(services => PlaceOrder(services));
        Assert.Empty(await Jobs(EmailTypes.OrderPlaced));
    }

    [Fact]
    public async Task A_cancellation_is_told_once_each_time_and_only_for_the_customers_order()
    {
        await Set(("Emails.Enabled.ORDER_CANCELED", "true"));
        await Factory.InScope(async services =>
        {
            var db = services.GetRequiredService<VibeDbContext>();
            var order = await PlaceOrder(services);
            var part = await BackOfficeOrderData.Order(db, parentId: order.Id);
            var admin = services.New<OrderAdminService>();
            foreach (var status in new[] { OrderStatus.Canceled, OrderStatus.New, OrderStatus.Canceled })
            {
                Assert.True((await admin.ChangeStatus(order.Id, new OrderStatusForm { StatusId = (int)status })).Success);
            }

            Assert.True((await admin.ChangeStatus(part.Id, new OrderStatusForm { StatusId = (int)OrderStatus.Canceled })).Success);
            var jobs = await Jobs(EmailTypes.OrderCanceled);
            Assert.Equal([order.Id, order.Id], jobs.Select(x => x.BusinessId.Value));
        });
    }
}
