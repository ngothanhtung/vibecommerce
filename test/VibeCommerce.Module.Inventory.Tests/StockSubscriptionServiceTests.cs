using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using VibeCommerce.Infrastructure.Templates;
using VibeCommerce.Module.Core.Extensions;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Inventory.Models;
using VibeCommerce.Module.Inventory.Services;
using Xunit;

namespace VibeCommerce.Module.Inventory.Tests;

/// <summary>These emails go out while stock is being received: a mail server that is down must not fail the receipt.</summary>
public class StockSubscriptionServiceTests
{
    private readonly InventoryTestStore _store = new();
    private readonly Mock<IEmailSender> _sender = new();
    private readonly List<string> _removed = [];

    private StockSubscriptionService Service(params string[] emails)
    {
        _store.AddProduct(10);
        var subscriptions = _store.Repository<ProductBackInStockSubscription>([.. emails.Select(x => new ProductBackInStockSubscription { ProductId = 10, CustomerEmail = x })]);
        subscriptions.Setup(x => x.Remove(It.IsAny<ProductBackInStockSubscription>())).Callback<ProductBackInStockSubscription>(x => _removed.Add(x.CustomerEmail));
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string> { ["FrontStore:BaseUrl"] = "https://shop.test" }).Build();
        return new StockSubscriptionService(subscriptions.Object, _sender.Object, Mock.Of<ITemplateRenderer>(), _store.Repository(_store.Products).Object,
            Mock.Of<IMediaService>(), Mock.Of<ICurrencyService>(), Mock.Of<IWorkContext>(), configuration, NullLogger<StockSubscriptionService>.Instance);
    }

    private void Fails(string email) =>
        _sender.Setup(x => x.SendEmailAsync(email, It.IsAny<string>(), It.IsAny<string>(), It.IsAny<bool>())).ThrowsAsync(new IOException("refused"));

    [Fact]
    public async Task Who_could_not_be_told_stays_subscribed_and_the_others_get_their_email()
    {
        var service = Service("a@test", "bad@test", "c@test");
        Fails("bad@test");
        await service.ProductBackInStockSendNotificationsAsync(10);
        Assert.Equal(["a@test", "c@test"], _removed);
    }

    [Fact]
    public async Task A_mail_server_that_is_down_is_not_tried_for_everybody()
    {
        var service = Service("a@test", "b@test", "c@test", "d@test");
        _sender.Setup(x => x.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<bool>())).ThrowsAsync(new IOException("refused"));
        await service.ProductBackInStockSendNotificationsAsync(10);
        Assert.Empty(_removed);
        _sender.Verify(x => x.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<bool>()), Times.Exactly(2));
    }
}
