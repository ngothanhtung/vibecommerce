import {
  ClockIcon,
  ChefHatIcon,
  MonitorIcon,
  ScanBarcodeIcon,
  ArrowLeftRightIcon,
  AwardIcon,
  BookOpenIcon,
  ChartColumnIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  PackageMinusIcon,
  ShieldAlertIcon,
  BadgePercentIcon,
  BikeIcon,
  BlocksIcon,
  ChartLineIcon,
  CoinsIcon,
  FoldersIcon,
  BuildingIcon,
  CreditCardIcon,
  DatabaseIcon,
  FilePenLineIcon,
  FileTextIcon,
  FolderTreeIcon,
  GlobeIcon,
  GiftIcon,
  HandshakeIcon,
  HeadsetIcon,
  HistoryIcon,
  LanguagesIcon,
  LayoutDashboardIcon,
  LayoutTemplateIcon,
  ListTreeIcon,
  MailIcon,
  MailsIcon,
  MapPinIcon,
  MenuIcon,
  MessageCircleQuestionIcon,
  MessagesSquareIcon,
  NewspaperIcon,
  PackageIcon,
  PackagePlusIcon,
  PaletteIcon,
  PanelsTopLeftIcon,
  ImagesIcon,
  PercentIcon,
  ReceiptTextIcon,
  Undo2Icon,
  ListChecksIcon,
  MessageSquareWarningIcon,
  Settings2Icon,
  SettingsIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  SlidersHorizontalIcon,
  SquarePenIcon,
  StarIcon,
  StoreIcon,
  TagIcon,
  TagsIcon,
  TicketIcon,
  BadgeCheckIcon,
  TruckIcon,
  UsersIcon,
  UsersRoundIcon,
  UserCogIcon,
  WalletIcon,
  WandSparklesIcon,
  WarehouseIcon,
  type LucideIcon,
  ScrollTextIcon,
  ShieldCheckIcon,
  KeyRoundIcon,
  WebhookIcon,
} from "lucide-react"
import { t } from "@/lib/i18n"

/* Back-office navigation: the sidebar (sidebar-07 block) and the header breadcrumb read it. A group holds links and
   folders (one more level, e.g. Kho > Phiếu kho > Chuyển kho); a folder's first link is its main page. */

export type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean; /** Hidden without this permission (one of them). */ permission?: string | string[]; /** Administrators only. */ adminOnly?: boolean }
export type NavFolder = { label: string; icon: LucideIcon; items: NavItem[] }
export type NavEntry = NavItem | NavFolder
export type NavGroup = { label: string; icon: LucideIcon; items: NavEntry[] }

export const isFolder = (entry: NavEntry): entry is NavFolder => "items" in entry

/** Every link of a group, folders flattened. */
export const navLinks = (entries: NavEntry[]): NavItem[] => entries.flatMap((entry) => (isFolder(entry) ? entry.items : [entry]))

export const DASHBOARD: NavItem = { to: "/", label: t("Dashboard"), icon: LayoutDashboardIcon, end: true }

export const NAV: NavGroup[] = [
  {
    label: t("Sales"),
    icon: ShoppingCartIcon,
    items: [
      {
        label: t("Orders"),
        icon: ShoppingBagIcon,
        items: [
          { to: "/orders", label: t("Orders"), icon: ShoppingBagIcon, permission: "orders.view" },
          { to: "/draft-orders", label: t("Draft orders"), icon: FilePenLineIcon, permission: "orders.manage" },
        ],
      },
      {
        label: t("Shipments"),
        icon: TruckIcon,
        items: [
          { to: "/shipments", label: t("Shipments"), icon: TruckIcon, permission: "shipments.view" },
          { to: "/shippers", label: t("Shippers"), icon: BikeIcon, permission: "shippers.view" },
        ],
      },
      {
        label: t("Point of sale"),
        icon: ScanBarcodeIcon,
        items: [
          { to: "/pos-registers", label: t("Registers"), icon: MonitorIcon, permission: "pos.view" },
          { to: "/pos-shifts", label: t("Shifts"), icon: ClockIcon, permission: "pos.view" },
        ],
      },
      { to: "/gift-cards", label: t("Gift cards"), icon: TicketIcon, permission: "gift-cards.view" },
      { to: "/return-requests", label: t("Return requests"), icon: Undo2Icon, permission: "returns.view" },
      {
        label: t("Customers"),
        icon: UsersIcon,
        items: [
          { to: "/customers", label: t("Customers"), icon: UsersIcon, permission: "customers.view" },
          { to: "/customer-groups", label: t("Customer groups"), icon: UsersRoundIcon, permission: "customers.view" },
        ],
      },
      { to: "/vendors", label: t("Sellers"), icon: StoreIcon, permission: "vendors.view" },
      {
        label: t("Promotions"),
        icon: BadgePercentIcon,
        items: [
          { to: "/cart-rules", label: t("Discount"), icon: BadgePercentIcon, permission: "discounts.view" },
          { to: "/price-lists", label: t("Price lists"), icon: ReceiptTextIcon, permission: "discounts.view" },
          { to: "/cart-rule-usages", label: t("Usage history"), icon: HistoryIcon, permission: "discounts.view" },
          { to: "/reward-points", label: t("Reward points"), icon: GiftIcon, permission: "reward-points.manage" },
        ],
      },
      {
        label: t("Affiliates"),
        icon: HandshakeIcon,
        items: [
          { to: "/affiliate-overview", label: t("Overview"), icon: ChartLineIcon, permission: "affiliates.view" },
          { to: "/affiliates", label: t("List"), icon: HandshakeIcon, permission: "affiliates.view" },
          { to: "/affiliate-commissions", label: t("Commission"), icon: CoinsIcon, permission: "affiliates.view" },
          { to: "/affiliate-payouts", label: t("Payouts"), icon: WalletIcon, permission: "affiliates.view" },
        ],
      },
    ],
  },
  {
    label: t("Catalog"),
    icon: PackageIcon,
    items: [
      { to: "/products", label: t("Products"), icon: PackageIcon },
      { to: "/categories", label: t("Category"), icon: FolderTreeIcon, permission: "catalog.categories.manage" },
      { to: "/brands", label: t("Brands"), icon: BadgeCheckIcon, permission: "catalog.categories.manage" },
      { to: "/product-prices", label: t("Update prices"), icon: TagIcon, permission: "catalog.products.manage" },
    ],
  },
  {
    label: t("Inventory"),
    icon: WarehouseIcon,
    items: [
      { to: "/inventory", label: t("Stock"), icon: WarehouseIcon, permission: "inventory.view" },
      {
        label: t("Stock documents"),
        icon: ClipboardListIcon,
        items: [
          { to: "/stock-receipts", label: t("Stock receipts"), icon: PackagePlusIcon, permission: "inventory.view" },
          { to: "/stock-issues", label: t("Stock issues"), icon: PackageMinusIcon, permission: "inventory.view" },
          { to: "/stock-transfers", label: t("Transfers"), icon: ArrowLeftRightIcon, permission: "inventory.view" },
          { to: "/stock-counts", label: t("Stock counts"), icon: ClipboardCheckIcon, permission: "inventory.view" },
        ],
      },
      {
        label: t("Ledger and reports"),
        icon: BookOpenIcon,
        items: [
          { to: "/stock-ledger", label: t("Stock ledger"), icon: BookOpenIcon, permission: "inventory.view" },
          { to: "/stock-report", label: t("Stock movement report"), icon: ChartColumnIcon, permission: "inventory.view" },
          { to: "/inventory-monitor", label: t("Inventory monitor"), icon: ShieldAlertIcon, permission: "inventory.view" },
        ],
      },
      { to: "/suppliers", label: t("Suppliers"), icon: TruckIcon, permission: "inventory.view" },
      { to: "/warehouses", label: t("Warehouses"), icon: BuildingIcon, permission: "inventory.view" },
    ],
  },
  {
    label: "CMS",
    icon: LayoutTemplateIcon,
    items: [
      {
        label: t("Page"),
        icon: FileTextIcon,
        items: [
          { to: "/pages", label: t("Content pages"), icon: FileTextIcon, permission: "cms.pages.manage" },
          { to: "/page-categories", label: t("Page categories"), icon: FolderTreeIcon, permission: "cms.pages.manage" },
        ],
      },
      { to: "/menus", label: "Menu", icon: MenuIcon, permission: "cms.pages.manage" },
      { to: "/media", label: t("Image gallery"), icon: ImagesIcon },
      { to: "/widgets", label: "Widget", icon: BlocksIcon, permission: "cms.widgets.manage" },
    ],
  },
  {
    label: t("Customer support"),
    icon: HeadsetIcon,
    items: [{ to: "/conversations", label: t("Conversations"), icon: MessagesSquareIcon, permission: ["support.view", "support.handle"] }],
  },
  {
    label: t("Content"),
    icon: NewspaperIcon,
    items: [
      {
        label: t("News"),
        icon: NewspaperIcon,
        items: [
          { to: "/news", label: t("News"), icon: NewspaperIcon, permission: "news.manage" },
          { to: "/news-categories", label: t("News categories"), icon: FoldersIcon, permission: "news.manage" },
        ],
      },
      {
        label: t("Reviews"),
        icon: StarIcon,
        items: [
          { to: "/reviews", label: t("Reviews"), icon: StarIcon, permission: "reviews.view" },
          { to: "/review-replies", label: t("Review replies"), icon: MessagesSquareIcon, permission: "reviews.view" },
          { to: "/comments", label: t("Q&A"), icon: MessageCircleQuestionIcon, permission: "reviews.view" },
        ],
      },
      { to: "/contacts", label: t("Contacts"), icon: MailIcon, permission: "contacts.view" },
    ],
  },
]

/**
 * Everything that is set up once and rarely opened again, under "System": the sidebar shows these sections instead of NAV
 * (components/app-sidebar.tsx), so the daily menu stays short. Lists of choices (return reasons, attributes, widget groups…)
 * belong here, next to the store's settings.
 */
export const SETTINGS: NavGroup[] = [
  {
    label: t("Store"),
    icon: StoreIcon,
    items: [
      { to: "/settings", label: t("Settings"), icon: SettingsIcon, permission: "settings.system.manage", end: true },
      { to: "/settings/email", label: t("Outgoing email"), icon: MailIcon, permission: "settings.system.manage" },
      { to: "/themes", label: t("Store theme"), icon: PaletteIcon, permission: "settings.store.manage" },
      { to: "/payments", label: t("Payment"), icon: CreditCardIcon, permission: "settings.store.manage" },
      { to: "/shipping", label: t("Shipping"), icon: TruckIcon, permission: "settings.store.manage" },
      {
        label: t("Tax"),
        icon: ReceiptTextIcon,
        items: [
          { to: "/tax-classes", label: t("Tax class"), icon: ReceiptTextIcon, permission: "settings.store.manage" },
          { to: "/tax-rates", label: t("Tax rates"), icon: PercentIcon, permission: "settings.store.manage" },
        ],
      },
      { to: "/countries", label: t("Countries and provinces"), icon: MapPinIcon, permission: "settings.store.manage" },
      { to: "/currencies", label: t("Currency"), icon: CoinsIcon, permission: "settings.store.manage" },
      {
        label: t("Language"),
        icon: GlobeIcon,
        items: [
          { to: "/languages", label: t("Language"), icon: GlobeIcon, permission: "localization.manage" },
          { to: "/localization", label: t("Translate UI"), icon: LanguagesIcon, permission: "localization.manage" },
        ],
      },
    ],
  },
  {
    label: t("Sales"),
    icon: ShoppingCartIcon,
    items: [
      {
        label: t("Point of sale"),
        icon: ScanBarcodeIcon,
        items: [
          { to: "/pos-settings", label: t("Settings"), icon: Settings2Icon, permission: "pos.view" },
          { to: "/pos-kitchen", label: t("Kitchen and modifiers"), icon: ChefHatIcon, permission: "pos.view" },
        ],
      },
      {
        label: t("Returns"),
        icon: Undo2Icon,
        items: [
          { to: "/return-request-reasons", label: t("Return reasons"), icon: MessageSquareWarningIcon, permission: "returns.manage" },
          { to: "/return-request-actions", label: t("Return action"), icon: ListChecksIcon, permission: "returns.manage" },
        ],
      },
      {
        label: t("Affiliates"),
        icon: HandshakeIcon,
        items: [
          { to: "/affiliate-settings", label: t("Settings"), icon: Settings2Icon, permission: "affiliates.manage" },
          { to: "/affiliate-tiers", label: t("Tiers"), icon: AwardIcon, permission: "affiliates.view" },
          { to: "/affiliate-rules", label: t("Commission rules"), icon: PercentIcon, permission: "affiliates.view" },
        ],
      },
    ],
  },
  {
    label: t("Goods and content"),
    icon: PackageIcon,
    items: [
      {
        label: t("Product attributes"),
        icon: TagsIcon,
        items: [
          { to: "/product-attributes", label: t("Attributes"), icon: TagsIcon, permission: "catalog.attributes.manage" },
          { to: "/product-attribute-groups", label: t("Attribute groups"), icon: ListTreeIcon, permission: "catalog.attributes.manage" },
          { to: "/product-options", label: t("Options (variations)"), icon: SlidersHorizontalIcon, permission: "catalog.attributes.manage" },
          { to: "/product-templates", label: t("Product templates"), icon: LayoutTemplateIcon, permission: "catalog.attributes.manage" },
        ],
      },
      {
        label: "Widget",
        icon: BlocksIcon,
        items: [
          { to: "/widget-zones", label: t("Widget zones"), icon: PanelsTopLeftIcon, permission: "cms.widgets.manage" },
          { to: "/widget-categories", label: t("Widget groups"), icon: FoldersIcon, permission: "cms.widgets.manage" },
        ],
      },
      { to: "/page-groups", label: t("Page groups"), icon: FoldersIcon, permission: "cms.pages.manage" },
      { to: "/contact-areas", label: t("Contact topics"), icon: ListTreeIcon, permission: "contacts.manage" },
    ],
  },
  {
    label: t("Staff"),
    icon: UserCogIcon,
    items: [
      { to: "/staff", label: t("Staff"), icon: UserCogIcon, permission: "staff.view" },
      { to: "/roles", label: t("Roles & permissions"), icon: ShieldCheckIcon, permission: "staff.view" },
      { to: "/audit-log", label: t("Audit log"), icon: ScrollTextIcon, permission: "audit-log.view" },
    ],
  },
  {
    label: t("Integrations and data"),
    icon: WebhookIcon,
    items: [
      { to: "/api-keys", label: t("API keys"), icon: KeyRoundIcon, permission: "integrations.manage" },
      { to: "/webhooks", label: "Webhook", icon: WebhookIcon, permission: "integrations.manage" },
      { to: "/email-jobs", label: t("Email log"), icon: MailsIcon, permission: "mail.view" },
      { to: "/sample-data", label: t("Sample data"), icon: DatabaseIcon, permission: "settings.sample-data" },
      { to: "/setup", label: t("Run setup again"), icon: WandSparklesIcon, adminOnly: true },
    ],
  },
]

/** The settings as one group, for the breadcrumb and ⌘K ("System > Tax > Tax rates"). */
export const SYSTEM: NavGroup = { label: t("System"), icon: Settings2Icon, items: SETTINGS.flatMap((group) => group.items) }

/** The page belongs to the settings. */
export const isSettingsRoute = (pathname: string) => navLinks(SYSTEM.items).some((item) => isActiveRoute(pathname, item))

/** Shortcuts in the "Quick actions" group (they open the add dialogs over their list). */
export const QUICK_ACTIONS: NavItem[] = [
  { to: "/products/new", label: t("Add product"), icon: PackagePlusIcon, permission: "catalog.products.manage" },
  { to: "/orders/new", label: t("Create order"), icon: ShoppingBagIcon, permission: "orders.manage" },
  { to: "/news/new", label: t("Write news"), icon: SquarePenIcon, permission: "news.manage" },
]

/** Screens reached from inside another one: [their group, their title] for the breadcrumb. */
const EXTRA: Record<string, [group: string, label: string]> = {
  "/translations": [t("Catalog"), t("Translations")],
}

export function isActiveRoute(pathname: string, item: NavItem) {
  return item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(item.to + "/")
}

/** Entries the user may open (by permission, or as an administrator); a folder left with one link becomes that link. */
export function visibleItems<T extends NavEntry>(entries: T[], can: (permission: string) => boolean, isAdmin: boolean): T[] {
  const allowed = (item: NavItem) => (!item.permission || [item.permission].flat().some(can)) && (!item.adminOnly || isAdmin)
  return entries.flatMap((entry) => {
    if (!isFolder(entry)) return allowed(entry) ? [entry] : []
    const items = entry.items.filter(allowed)
    if (items.length === 0) return []
    return [(items.length === 1 ? items[0] : { ...entry, items }) as T]
  })
}

/** Group, folder and page of the current URL, for the header breadcrumb. */
export function locate(pathname: string): { group?: NavGroup; folder?: NavFolder; label: string } {
  if (pathname === "/") return { label: DASHBOARD.label }
  // An entry may be a page below another one (/settings/email); every other address belongs to its first segment.
  const root = navLinks([...NAV, SYSTEM].flatMap((group) => group.items)).some((item) => item.to === pathname) ? pathname : "/" + pathname.split("/")[1]
  for (const group of [...NAV, SYSTEM]) {
    for (const entry of group.items) {
      if (!isFolder(entry)) {
        if (entry.to === root) return { group, label: entry.label }
        continue
      }
      const item = entry.items.find((i) => i.to === root)
      // The folder's main page shows as "Group > Folder"; its other pages as "Group > Folder > Page". A settings folder has no
      // main page ("System > Point of sale > Settings").
      if (item) return item.label === entry.label || (item === entry.items[0] && group !== SYSTEM) ? { group, label: entry.label } : { group, folder: entry, label: item.label }
    }
  }
  if (root === "/account") return { label: t("Account security") }
  const extra = EXTRA[root]
  if (extra) return { group: NAV.find((g) => g.label === extra[0]), label: extra[1] }
  return { label: t("Administration") }
}
