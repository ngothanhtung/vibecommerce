using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Moq;
using VibeCommerce.Module.Core.Emails;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Inventory.Models;
using VibeCommerce.Module.Inventory.Services;
using Xunit;

namespace VibeCommerce.Module.Inventory.Tests;

/// <summary>
/// These emails go out while stock is being received: as long as they are sent directly, a mail server that is down must
/// not fail the receipt. Queued ones are covered by the integration tests.
/// </summary>
public class StockSubscriptionServiceTests
{
    private readonly InventoryTestStore _store = new();
    private readonly Mock<IEmailQueue> _queue = new();
    private readonly List<string> _removed = [];

    private StockSubscriptionService Service(params string[] emails)
    {
        _store.AddProduct(10);
        var subscriptions = _store.Repository<ProductBackInStockSubscription>([.. emails.Select(x => new ProductBackInStockSubscription { ProductId = 10, CustomerEmail = x })]);
        subscriptions.Setup(x => x.Remove(It.IsAny<ProductBackInStockSubscription>())).Callback<ProductBackInStockSubscription>(x => _removed.Add(x.CustomerEmail));
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string> { ["FrontStore:BaseUrl"] = "https://shop.test" }).Build();
        return new StockSubscriptionService(subscriptions.Object, _queue.Object, _store.Repository(_store.Products).Object, Mock.Of<IMediaService>(), Mock.Of<IWorkContext>(), configuration);
    }

    private void Answers(Func<string, bool> sent) =>
        _queue.Setup(x => x.Send(It.IsAny<EmailRequest>())).ReturnsAsync((EmailRequest request) => new EmailDelivery(sent(request.RecipientEmail)));

    [Fact]
    public async Task Who_could_not_be_told_stays_subscribed_and_the_others_get_their_email()
    {
        var service = Service("a@test", "bad@test", "c@test");
        Answers(x => x != "bad@test");
        await service.ProductBackInStockSendNotificationsAsync(10);
        Assert.Equal(["a@test", "c@test"], _removed);
    }

    [Fact]
    public async Task A_mail_server_that_is_down_is_not_tried_for_everybody()
    {
        var service = Service("a@test", "b@test", "c@test", "d@test");
        Answers(_ => false);
        await service.ProductBackInStockSendNotificationsAsync(10);
        Assert.Empty(_removed);
        _queue.Verify(x => x.Send(It.IsAny<EmailRequest>()), Times.Exactly(2));
    }
}
