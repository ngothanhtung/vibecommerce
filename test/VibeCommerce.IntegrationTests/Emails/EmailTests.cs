using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using VibeCommerce.Infrastructure.Json;
using VibeCommerce.Module.Checkouts.Services;
using VibeCommerce.Module.Checkouts.ViewModels;
using VibeCommerce.Module.Core.Data;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Services;
using Xunit;

namespace VibeCommerce.IntegrationTests.Emails;

/// <summary>
/// Base of the email queue's tests: a mail server of their own, settings that are put back afterwards, and workers made by
/// hand (the cash register host, which runs the tests, sends nothing by itself).
/// </summary>
public abstract class EmailTests(PosApiFactory factory) : IAsyncLifetime
{
    private readonly Dictionary<string, string> _before = [];

    protected PosApiFactory Factory { get; } = factory;

    protected FakeSmtpServer Smtp { get; } = new();

    protected LogCollector Log { get; } = new();

    public virtual async Task InitializeAsync()
    {
        // Orders of the other tests sharing the database queued their emails too.
        await Db(db => db.Set<EmailJob>().ExecuteDeleteAsync());
        await Set(("SmtpServer", "127.0.0.1"), ("SmtpPort", Smtp.Port.ToString()), ("SmtpUsername", ""), ("SmtpPassword", ""),
            ("SmtpAllowInsecure", "true"), ("SmtpFromAddress", "shop@store.test"), ("SmtpFromName", "Cửa hàng"), ("SmtpReplyTo", "help@store.test"));
    }

    public virtual async Task DisposeAsync()
    {
        await Set([.. _before.Select(x => (x.Key, x.Value))]);
        Smtp.Dispose();
    }

    protected Task<T> Db<T>(Func<VibeDbContext, Task<T>> action) => Factory.InScope(services => action(services.GetRequiredService<VibeDbContext>()));

    /// <summary>A null value removes the setting.</summary>
    protected Task Set(params (string Key, string Value)[] settings) => Factory.InScope(async services =>
    {
        var db = services.GetRequiredService<VibeDbContext>();
        foreach (var (key, value) in settings)
        {
            var row = await db.Set<AppSetting>().SingleOrDefaultAsync(x => x.Id == key);
            _before.TryAdd(key, row?.Value);
            if (row == null && value != null)
            {
                db.Add(new AppSetting(key) { Module = "Core", Value = value });
            }
            else if (value == null && row != null)
            {
                db.Remove(row);
            }
            else if (row != null)
            {
                row.Value = value;
            }
        }

        await db.SaveChangesAsync();
        ((IConfigurationRoot)services.GetRequiredService<IConfiguration>()).Reload();
    });

    /// <summary>A worker of its own, as if in another process.</summary>
    protected EmailDispatcher Worker(EmailWorkerOptions options = null, EmailWorkerState state = null) =>
        new(Factory.Services.GetRequiredService<IServiceScopeFactory>(), state ?? new EmailWorkerState(), Options.Create(options ?? new EmailWorkerOptions()), Log.For<EmailDispatcher>());

    /// <summary>Sends everything that is due, once.</summary>
    protected async Task Run(EmailDispatcher worker = null)
    {
        worker ??= Worker();
        foreach (var lane in Enum.GetValues<EmailLane>())
        {
            foreach (var lease in await worker.Claim(lane, 1000))
            {
                await worker.Send(lease);
            }
        }
    }

    protected Task<EmailJob> Job(long id) => Db(db => db.Set<EmailJob>().AsNoTracking().Include(x => x.Attempts.OrderBy(a => a.AttemptNo)).SingleAsync(x => x.Id == id));

    protected Task<List<EmailJob>> Jobs(string type) => Db(db => db.Set<EmailJob>().AsNoTracking().Where(x => x.Type == type).OrderBy(x => x.Id).ToListAsync());

    /// <summary>An email about a made up payment.</summary>
    protected async Task<EmailJob> Enqueue(string key = null, string email = "buyer@example.test", decimal amount = 100, string locale = "vi-VN")
    {
        await Set(("Emails.Enabled.PAYMENT_SUCCEEDED", "true"));
        return await InTransaction(services => services.GetRequiredService<IEmailQueue>().Enqueue(new EmailRequest
        {
            Key = key ?? Guid.NewGuid().ToString(),
            Type = EmailTypes.PaymentSucceeded,
            RecipientEmail = email,
            Locale = locale,
            Data = new Module.Orders.Emails.OrderNoticeData(12, "Nguyễn Văn A", amount, new EmailCurrency("vi-VN", 0))
        }));
    }

    protected Task<T> InTransaction<T>(Func<IServiceProvider, Task<T>> action) => Factory.InScope(async services =>
    {
        using var transaction = await services.GetRequiredService<VibeDbContext>().Database.BeginTransactionAsync();
        var result = await action(services);
        await transaction.CommitAsync();
        return result;
    });

    /// <summary>Lets time pass for one job.</summary>
    protected Task Due(long jobId) => Db(db => db.Set<EmailJob>().Where(x => x.Id == jobId)
        .ExecuteUpdateAsync(s => s.SetProperty(x => x.AvailableOn, DateTimeOffset.UtcNow.AddSeconds(-1))));

    protected Task LeaseEnds(long jobId) => Db(db => db.Set<EmailJob>().Where(x => x.Id == jobId)
        .ExecuteUpdateAsync(s => s.SetProperty(x => x.LeaseUntil, DateTimeOffset.UtcNow.AddSeconds(-1))));

    protected static async Task<Order> PlaceOrder(IServiceProvider services, User customer = null, decimal price = 120_000, OrderStatus status = OrderStatus.New, string method = "CashOnDelivery")
    {
        var db = services.GetRequiredService<VibeDbContext>();
        customer ??= await TestData.Customer(db, "Nguyễn <b>Khách</b>");
        var product = await TestData.Product(db, price);
        var checkout = await services.GetRequiredService<ICheckoutService>()
            .Create(customer.Id, customer.Id, [new CartItemToCheckoutVm { ProductId = product.Id, Quantity = 2 }], null);
        var address = await TestData.SeededAddress(db);
        var order = await services.GetRequiredService<IOrderService>().CreateOrder(checkout.Id, method, 0, null, address, address, status,
            new OrderCreateOptions { InStoreShipping = true, AttachAffiliate = false });
        Assert.True(order.Success, order.Error);
        return order.Value;
    }

    protected static T Payload<T>(EmailJob job) => VibeJson.Deserialize<T>(job.Payload);
}

/// <summary>Everything the code under test logs, to look for what must not be in it.</summary>
public sealed class LogCollector : ILoggerProvider
{
    public ConcurrentQueue<string> Lines { get; } = [];

    public ILogger<T> For<T>() => new Logger<T>(this);

    /// <summary>Everything the host logs too, once added to its <see cref="ILoggerFactory"/>.</summary>
    public ILogger CreateLogger(string categoryName) => new Logger<LogCollector>(this);

    public void Dispose()
    {
    }

    private sealed class Logger<T>(LogCollector owner) : ILogger<T>
    {
        public IDisposable BeginScope<TState>(TState state) => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception exception, Func<TState, Exception, string> formatter) =>
            owner.Lines.Enqueue($"{formatter(state, exception)} {exception}");
    }
}
