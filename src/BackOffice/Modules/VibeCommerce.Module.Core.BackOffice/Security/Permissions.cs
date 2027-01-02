using System.Collections.Generic;
using VibeCommerce.Infrastructure.Security;

namespace VibeCommerce.Module.Core.BackOffice.Security;

/// <summary>
/// The standard back-office permissions. Areas holding customer or money data have <c>.view</c> + <c>.manage</c>
/// (<c>.manage</c> implies <c>.view</c>); reference data every screen needs (catalog, tax classes, warehouses,
/// locations…) can be read by any staff member, so those areas only have <c>.manage</c>.
/// </summary>
public static class Permissions
{
    public const string DashboardView = "dashboard.view";

    public const string OrdersView = "orders.view";
    public const string OrdersManage = "orders.manage";

    /// <summary>Give money back for an order, through the payment gateway or recorded by hand.</summary>
    public const string OrdersRefund = "orders.refund";

    public const string ShipmentsView = "shipments.view";
    public const string ShipmentsManage = "shipments.manage";

    /// <summary>The store's own delivery people (shipper portal accounts).</summary>
    public const string ShippersView = "shippers.view";
    public const string ShippersManage = "shippers.manage";

    public const string ReturnsView = "returns.view";
    public const string ReturnsManage = "returns.manage";

    public const string GiftCardsView = "gift-cards.view";
    public const string GiftCardsManage = "gift-cards.manage";

    public const string CustomersView = "customers.view";
    public const string CustomersManage = "customers.manage";

    /// <summary>Sellers of the marketplace and their seller portal accounts.</summary>
    public const string VendorsView = "vendors.view";
    public const string VendorsManage = "vendors.manage";

    public const string RewardPointsManage = "reward-points.manage";

    public const string AffiliatesView = "affiliates.view";
    public const string AffiliatesManage = "affiliates.manage";
    public const string AffiliatesPayouts = "affiliates.payouts";

    public const string DiscountsView = "discounts.view";
    public const string DiscountsManage = "discounts.manage";

    public const string ProductsManage = "catalog.products.manage";
    public const string CategoriesManage = "catalog.categories.manage";
    public const string AttributesManage = "catalog.attributes.manage";

    public const string InventoryView = "inventory.view";
    public const string InventoryManage = "inventory.manage";
    public const string InventoryApprove = "inventory.approve";
    public const string InventoryCost = "inventory.cost";

    public const string PagesManage = "cms.pages.manage";
    public const string WidgetsManage = "cms.widgets.manage";
    public const string NewsManage = "news.manage";

    /// <summary>Rename and delete images of the editors' image library (browsing and uploading is open to every staff member who edits rich text).</summary>
    public const string MediaManage = "media.manage";

    public const string ReviewsView = "reviews.view";
    public const string ReviewsManage = "reviews.manage";

    public const string ContactsView = "contacts.view";
    public const string ContactsManage = "contacts.manage";

    public const string LocalizationManage = "localization.manage";

    public const string StoreSettingsManage = "settings.store.manage";
    public const string SystemSettingsManage = "settings.system.manage";
    public const string SampleData = "settings.sample-data";

    public const string StaffView = "staff.view";
    public const string StaffManage = "staff.manage";

    public const string AuditLogView = "audit-log.view";

    /// <summary>API keys and webhooks. Webhooks send order and customer data to other software, whatever else the holder may see.</summary>
    public const string IntegrationsManage = "integrations.manage";

    /// <summary>The email log: what was sent to whom (masked), and what failed.</summary>
    public const string MailView = "mail.view";

    /// <summary>Sending again, canceling and settling emails of the log.</summary>
    public const string MailManage = "mail.manage";
}

/// <summary>Labels and groups of <see cref="Permissions"/> for the role editor (Vietnamese keys; the admin app translates them).</summary>
public class StandardPermissionProvider : IPermissionProvider
{
    public IEnumerable<PermissionDefinition> Permissions { get; } =
    [
        new(Security.Permissions.DashboardView, "Overview", "View the sales dashboard"),

        new(Security.Permissions.OrdersView, "Orders", "View orders, invoices and exports"),
        new(Security.Permissions.OrdersManage, "Orders", "Create orders, change status, edit orders"),
        new(Security.Permissions.OrdersRefund, "Orders", "Refund orders"),
        new(Security.Permissions.ShipmentsView, "Orders", "View shipments"),
        new(Security.Permissions.ShipmentsManage, "Orders", "Create and update shipments"),
        new(Security.Permissions.ShippersView, "Orders", "View shippers"),
        new(Security.Permissions.ShippersManage, "Orders", "Add and edit shipper accounts"),
        new(Security.Permissions.ReturnsView, "Orders", "View return requests"),
        new(Security.Permissions.ReturnsManage, "Orders", "Handle return requests, edit reasons and actions"),
        new(Security.Permissions.GiftCardsView, "Orders", "View gift cards"),
        new(Security.Permissions.GiftCardsManage, "Orders", "Create and edit gift cards and their settings"),

        new(Security.Permissions.CustomersView, "Customers", "View customers and customer groups"),
        new(Security.Permissions.CustomersManage, "Customers", "Add, edit and delete customers and customer groups"),
        new(Security.Permissions.RewardPointsManage, "Customers", "Adjust reward points and their settings"),

        new(Security.Permissions.VendorsView, "Sellers", "View sellers and their accounts"),
        new(Security.Permissions.VendorsManage, "Sellers", "Add and edit sellers and seller portal accounts"),

        new(Security.Permissions.AffiliatesView, "Affiliates", "View affiliates, commissions and payouts"),
        new(Security.Permissions.AffiliatesManage, "Affiliates", "Approve and edit affiliates, tiers, commission rules and settings"),
        new(Security.Permissions.AffiliatesPayouts, "Affiliates", "Create and process commission payouts"),

        new(Security.Permissions.DiscountsView, "Promotions", "View discounts, price lists and usage"),
        new(Security.Permissions.DiscountsManage, "Promotions", "Create and edit discounts and price lists"),

        new(Security.Permissions.ProductsManage, "Catalog", "Add, edit and delete products, prices and translations"),
        new(Security.Permissions.CategoriesManage, "Catalog", "Edit categories and brands"),
        new(Security.Permissions.AttributesManage, "Catalog", "Edit attributes, options and product templates"),
        new(Security.Permissions.InventoryView, "Inventory", "View stock, the stock ledger, documents, counts and reports"),
        new(Security.Permissions.InventoryManage, "Inventory", "Create receipts, issues, transfers and counts; edit warehouses, suppliers and bundles"),
        new(Security.Permissions.InventoryApprove, "Inventory", "Approve and post stock documents and counts; quick adjustments; cancel posted documents"),
        new(Security.Permissions.InventoryCost, "Inventory", "View costs, stock value and cost of goods sold"),

        new(Security.Permissions.PagesManage, "Content", "Edit pages, page categories and menus"),
        new(Security.Permissions.WidgetsManage, "Content", "Edit widgets, widget zones and groups"),
        new(Security.Permissions.NewsManage, "Content", "Write and edit news"),
        new(Security.Permissions.MediaManage, "Content", "Edit, resize and delete images of the image library"),
        new(Security.Permissions.ReviewsView, "Content", "View reviews and comments"),
        new(Security.Permissions.ReviewsManage, "Content", "Moderate and reply to reviews and comments"),
        new(Security.Permissions.ContactsView, "Content", "View customer contacts"),
        new(Security.Permissions.ContactsManage, "Content", "Handle contacts, edit contact areas"),

        new(Security.Permissions.LocalizationManage, "System", "Languages, UI and content translations"),
        new(Security.Permissions.StoreSettingsManage, "System", "Theme, payments, shipping, taxes and countries"),
        new(Security.Permissions.SystemSettingsManage, "System", "General system settings"),
        new(Security.Permissions.SampleData, "System", "Reload sample data (deletes sales data)"),
        new(Security.Permissions.StaffView, "System", "View staff and roles"),
        new(Security.Permissions.StaffManage, "System", "Add and edit staff, assign permissions"),
        new(Security.Permissions.AuditLogView, "System", "View the audit log"),
        new(Security.Permissions.IntegrationsManage, "System", "API keys and webhooks (send orders and customers to other software)"),
        new(Security.Permissions.MailView, "System", "View the email log"),
        new(Security.Permissions.MailManage, "System", "Retry, cancel and resend emails")
    ];
}
