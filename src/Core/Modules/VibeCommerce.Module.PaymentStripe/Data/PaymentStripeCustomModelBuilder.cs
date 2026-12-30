using Microsoft.EntityFrameworkCore;
using VibeCommerce.Infrastructure.Data;
using VibeCommerce.Module.Payments.Models;

namespace VibeCommerce.Module.PaymentStripe.Data;

public class PaymentStripeCustomModelBuilder : ICustomModelBuilder
{
    public void Build(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<PaymentProvider>().HasData(
            new PaymentProvider("Stripe") { Name = "Stripe", LandingViewComponentName = "StripeLanding", ConfigureUrl = "payments-stripe-config", IsEnabled = true, AdditionalSettings = "{\"PublicKey\": \"YOUR_STRIPE_PUBLISHABLE_KEY\", \"PrivateKey\" : \"YOUR_STRIPE_SECRET_KEY\"}" }
        );
    }
}
