using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.Extensions.Logging;
using VibeCommerce.Infrastructure.Templates;
using VibeCommerce.Module.Core.Models;
using VibeCommerce.Module.Core.Services;
using VibeCommerce.Module.Orders.Models;
using VibeCommerce.Module.Orders.Templates;

namespace VibeCommerce.Module.Orders.Services;

public class OrderEmailService(IEmailSender emailSender, ITemplateRenderer templateRenderer, ILogger<OrderEmailService> logger) : IOrderEmailService
{
    private readonly IEmailSender _emailSender = emailSender;
    private readonly ITemplateRenderer _templateRenderer = templateRenderer;
    private readonly ILogger _logger = logger;

    /// <summary>
    /// Accounts without an email (the POS walk-in customer, phone-only customers) get nothing. The order is already saved:
    /// an email that cannot be sent is logged and never turns a placed order into an error.
    /// </summary>
    public async Task SendEmailToUser(User user, Order order)
    {
        if (string.IsNullOrWhiteSpace(user?.Email))
        {
            return;
        }

        try
        {
            var emailBody = await _templateRenderer.RenderAsync<OrderEmailToCustomer>(new Dictionary<string, object> { [nameof(OrderEmailToCustomer.Order)] = order });
            var emailSubject = $"Order information #{order.Id}";
            await _emailSender.SendEmailAsync(user.Email, emailSubject, emailBody, true);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "The email about order {OrderId} could not be sent", order.Id);
        }
    }
}
