import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ImageIcon, LoaderCircleIcon, SearchIcon, ShoppingBagIcon, UserRoundIcon } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { useNavigate } from "react-router"
import { StatusDot } from "@/components/status"
import { Button } from "@/components/ui/button"
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command"
import { fetchGrid } from "@/lib/api"
import { useMoney } from "@/lib/format"
import { t } from "@/lib/i18n"
import { ORDER_STATUS } from "@/lib/labels"
import { DASHBOARD, NAV, QUICK_ACTIONS, SYSTEM, isFolder, visibleItems, type NavItem } from "@/lib/nav"
import { useCan, useSession } from "@/lib/session"

type OrderHit = { id: number; customerName: string | null; customerEmail: string | null; orderTotal: number; orderStatus: string }
type ProductHit = { id: number; name: string; sku?: string | null; price?: number; thumbnailImageUrl?: string | null }
type CustomerHit = { id: number; fullName: string; email: string | null; phoneNumber?: string | null }

/** A page of the admin with the group it belongs to ("Bán hàng > Vận đơn"). */
type PageHit = NavItem & { path: string }

const HITS = 5
const isMac = /Mac|iPhone|iPad/.test(navigator.platform)

/** Lower case without accents, so "don hang" finds "Đơn hàng". */
const plain = (value: string) => value.toLowerCase().replaceAll("đ", "d").normalize("NFD").replace(/\p{M}/gu, "")

/** ⌘K / Ctrl+K: jump to a page, a quick action, or an order, product or customer. The search runs on the server lists. */
export function CommandMenu() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return
      event.preventDefault()
      setOpen((value) => !value)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  return (
    <>
      <Button variant="outline" size="sm" aria-label={t("Tìm nhanh")} aria-keyshortcuts="Meta+K Control+K" onClick={() => setOpen(true)}>
        <SearchIcon aria-hidden />
        <span className="hidden text-muted-foreground lg:inline">{t("Tìm nhanh")}</span>
        <kbd className="hidden font-sans text-xs text-muted-foreground lg:inline">{isMac ? "⌘K" : "Ctrl K"}</kbd>
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title={t("Tìm nhanh")} description={t("Tìm trang, đơn hàng, sản phẩm, khách hàng")} className="sm:max-w-xl">
        {/* Mounted only while open: every opening starts from an empty box. */}
        <CommandMenuBody onClose={() => setOpen(false)} />
      </CommandDialog>
    </>
  )
}

function CommandMenuBody({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const session = useSession()
  const can = useCan()
  const money = useMoney()
  const [term, setTerm] = useState("")
  const [search, setSearch] = useState("")

  useEffect(() => {
    const timer = setTimeout(() => setSearch(term.trim()), 250)
    return () => clearTimeout(timer)
  }, [term])

  const pages = useMemo<PageHit[]>(() => {
    const groups = [...NAV, SYSTEM].flatMap((group) =>
      visibleItems(group.items, can, session.isAdmin).flatMap((entry) =>
        isFolder(entry) ? entry.items.map((item) => ({ ...item, path: `${group.label} › ${entry.label}` })) : [{ ...entry, path: group.label }]
      )
    )
    return [{ ...DASHBOARD, path: "" }, ...groups]
  }, [can, session.isAdmin])

  const words = plain(term).split(/\s+/).filter(Boolean)
  const matches = (text: string) => words.every((word) => plain(text).includes(word))
  const actions = visibleItems(QUICK_ACTIONS, can, session.isAdmin).filter((item) => matches(item.label))
  // Pages named like the search come before those only found through their group.
  const pageHits = words.length
    ? pages
        .filter((item) => matches(`${item.label} ${item.path}`))
        .sort((a, b) => Number(matches(b.label)) - Number(matches(a.label)))
        .slice(0, 8)
    : []

  // One digit is enough for an order number; names need two letters.
  const ready = search.length > 1 || /^#?\d+$/.test(search)
  const grid = <T,>(key: string, path: string, filter: Record<string, unknown>, sort: string, enabled: boolean) => ({
    queryKey: ["command", key, search],
    queryFn: () => fetchGrid<T>(path, { page: 1, pageSize: HITS, search: { Search: search, ...filter }, sort: { predicate: sort, reverse: true } }),
    enabled: enabled && ready,
    placeholderData: keepPreviousData,
    meta: { silent: true },
  })
  const orders = useQuery(grid<OrderHit>("orders", "/api/orders/grid", {}, "CreatedOn", can("orders.view")))
  const products = useQuery(grid<ProductHit>("products", "/api/products/grid", { IsVisibleIndividually: true }, "Id", true))
  const customers = useQuery(grid<CustomerHit>("customers", "/api/customers/grid", {}, "Id", can("customers.view")))

  const hits = <T,>(query: { data?: { items: T[] } }) => (ready && term.trim() ? query.data?.items ?? [] : [])
  const orderHits = hits(orders)
  const productHits = hits(products)
  const customerHits = hits(customers)
  const waiting = term.trim() !== search || orders.isFetching || products.isFetching || customers.isFetching
  const failed = [orders, products, customers].some((query) => query.isError)

  const go = (to: string) => {
    onClose()
    navigate(to)
  }

  return (
    <Command shouldFilter={false} label={t("Tìm nhanh")}>
      <CommandInput autoFocus value={term} onValueChange={setTerm} placeholder={t("Tìm trang, đơn hàng, sản phẩm, khách hàng…")} />
      <CommandList className="max-h-[min(28rem,60svh)]">
        <CommandEmpty>
          {waiting ? (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <LoaderCircleIcon className="size-4 animate-spin" aria-hidden /> {t("Đang tìm…")}
            </span>
          ) : (
            t("Không tìm thấy kết quả nào.")
          )}
        </CommandEmpty>
        {failed && !waiting ? <p className="px-3 py-2 text-sm text-destructive">{t("Không tìm được trong dữ liệu. Hãy thử lại.")}</p> : null}
        {orderHits.length ? (
          <CommandGroup heading={t("Đơn hàng")}>
            {orderHits.map((order) => (
              <CommandItem key={order.id} value={`order-${order.id}`} onSelect={() => go(`/orders/${order.id}`)}>
                <ShoppingBagIcon aria-hidden />
                <span className="font-medium">#{order.id}</span>
                <span className="min-w-0 truncate">{order.customerName || order.customerEmail}</span>
                <StatusDot tone={ORDER_STATUS[order.orderStatus]?.tone ?? "grey"}>{ORDER_STATUS[order.orderStatus]?.label ?? order.orderStatus}</StatusDot>
                <CommandShortcut className="tracking-normal tabular-nums">{money(order.orderTotal)}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {productHits.length ? (
          <CommandGroup heading={t("Sản phẩm")}>
            {productHits.map((product) => (
              <CommandItem key={product.id} value={`product-${product.id}`} onSelect={() => go(`/products/${product.id}`)}>
                <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-sm border bg-muted/40">
                  {product.thumbnailImageUrl ? <img src={product.thumbnailImageUrl} alt="" className="size-full object-cover" /> : <ImageIcon className="size-3" aria-hidden />}
                </span>
                <span className="min-w-0 truncate">{product.name}</span>
                {product.sku ? <span className="shrink-0 text-muted-foreground">{product.sku}</span> : null}
                <CommandShortcut className="tracking-normal tabular-nums">{product.price == null ? "" : money(product.price)}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {customerHits.length ? (
          <CommandGroup heading={t("Khách hàng")}>
            {customerHits.map((customer) => (
              <CommandItem key={customer.id} value={`customer-${customer.id}`} onSelect={() => go(`/customers/${customer.id}`)}>
                <UserRoundIcon aria-hidden />
                <span className="min-w-0 truncate">{customer.fullName}</span>
                <span className="min-w-0 truncate text-muted-foreground">{[customer.email, customer.phoneNumber].filter(Boolean).join(" · ")}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {pageHits.length ? (
          <CommandGroup heading={t("Trang")}>
            {pageHits.map((item) => (
              <CommandItem key={item.to} value={`page-${item.to}`} onSelect={() => go(item.to)}>
                <item.icon aria-hidden />
                <span>{item.label}</span>
                <CommandShortcut className="truncate tracking-normal">{item.path}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {actions.length ? (
          <CommandGroup heading={t("Thao tác nhanh")}>
            {actions.map((item) => (
              <CommandItem key={item.to} value={`action-${item.to}`} onSelect={() => go(item.to)}>
                <item.icon aria-hidden />
                <span>{item.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
    </Command>
  )
}
