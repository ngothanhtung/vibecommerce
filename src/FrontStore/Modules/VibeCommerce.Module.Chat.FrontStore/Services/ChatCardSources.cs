using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Catalog.Models;
using VibeCommerce.Module.Chat.Models;
using VibeCommerce.Module.Chat.Services;
using VibeCommerce.Module.Orders.Models;

namespace VibeCommerce.Module.Chat.FrontStore.Services;

/// <summary>A product anybody can see in the shop; a variant that has no page of its own shows as its product.</summary>
public class ProductChatCardSource(IRepository<Product> productRepository, IRepository<ProductLink> productLinkRepository) : IChatCardSource
{
    private readonly IRepository<Product> _productRepository = productRepository;
    private readonly IRepository<ProductLink> _productLinkRepository = productLinkRepository;

    public ChatMessageType Type => ChatMessageType.Product;

    public async Task<ChatCard> Get(ChatParty customer, long referenceId)
    {
        var product = await Find(referenceId);
        if (product is { Visible: false })
        {
            var parentId = await _productLinkRepository.Query()
                .Where(x => x.LinkedProductId == referenceId && x.LinkType == ProductLinkType.Super).Select(x => (long?)x.ProductId).FirstOrDefaultAsync();
            product = parentId == null ? null : await Find(parentId.Value);
        }

        return product is { Visible: true } ? product.Card : null;
    }

    private Task<Found> Find(long id) => _productRepository.Query().Where(x => x.Id == id && x.IsPublished && !x.IsDeleted)
        .Select(x => new Found(x.IsVisibleIndividually, new ChatCard(x.Id, x.Name, x.ThumbnailImage.FileName, x.Slug, null))).FirstOrDefaultAsync();

    private sealed record Found(bool Visible, ChatCard Card);
}

/// <summary>One of the signed-in customer's own orders (the whole order, not a seller's part). Guests have none to show.</summary>
public class OrderChatCardSource(IRepository<Order> orderRepository) : IChatCardSource
{
    private readonly IRepository<Order> _orderRepository = orderRepository;

    public ChatMessageType Type => ChatMessageType.Order;

    public async Task<ChatCard> Get(ChatParty customer, long referenceId) => customer.IsGuest
        ? null
        : await _orderRepository.Query().Where(x => x.Id == referenceId && x.ParentId == null && x.CustomerId == customer.UserId)
            .Select(x => new ChatCard(x.Id, "#" + x.Id, null, null, (int)x.OrderStatus)).FirstOrDefaultAsync();
}
