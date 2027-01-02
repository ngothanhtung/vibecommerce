import { useMemo, useRef, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import {
  ArrowLeftIcon,
  ArrowRightLeftIcon,
  BanIcon,
  ChefHatIcon,
  CombineIcon,
  EllipsisVerticalIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
  PrinterIcon,
  ReceiptTextIcon,
  SearchIcon,
  SendIcon,
  Trash2Icon,
  UserRoundPenIcon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"
import { ErrorAlert } from "@/components/common"
import { ProductImage } from "@/components/product-image"
import { BillDialog } from "@/components/restaurant/bill-dialog"
import { ItemDialog, MergeDialog, MoveDialog, TabInfoDialog, TextDialog, TicketsDialog, VoidDialog, type ItemChoice } from "@/components/restaurant/tab-dialogs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { priceNow } from "@/lib/catalog"
import { db, fold, type CatalogItem, type DraftLine } from "@/lib/db"
import { formatTime, useMoney } from "@/lib/format"
import { t } from "@/lib/i18n"
import { printKitchenTickets, printPreBill } from "@/lib/kitchen"
import { NetworkError, errorMessage } from "@/lib/problem"
import { cancelTab, drafts, groupsFor, lineTotal, sendRound, TAB_DINE_IN, TICKET_ORDER, useDraft, useMenu, withDescendants, type Tab, type TabLine } from "@/lib/restaurant"
import { cn } from "@/lib/utils"

const NO_LINES: DraftLine[] = []

/** A menu tile: a dish, or a dish with several variants (sizes) shown once. */
type Tile = { key: string; name: string; items: CatalogItem[]; from: number; image: string | null }

function tilesOf(products: CatalogItem[]): Tile[] {
  const byParent = new Map<number, CatalogItem[]>()
  const tiles: Tile[] = []
  for (const p of products) {
    if (p.parentId == null) {
      tiles.push({ key: `p${p.id}`, name: p.name, items: [p], from: priceNow(p), image: p.thumbnailUrl })
      continue
    }
    const list = byParent.get(p.parentId)
    if (list) list.push(p)
    else {
      const items = [p]
      byParent.set(p.parentId, items)
      tiles.push({ key: `g${p.parentId}`, name: p.parentName ?? p.name, items, from: 0, image: null })
    }
  }
  for (const tile of tiles) {
    tile.from = Math.min(...tile.items.map((i) => priceNow(i)))
    tile.image ??= tile.items.find((i) => i.thumbnailUrl)?.thumbnailUrl ?? null
  }
  return tiles.sort((a, b) => a.name.localeCompare(b.name, "vi"))
}

/** A tab being served: the menu on the left, the tab (sent and not yet sent items) on the right. */
export function OrderView({ tab, online, catalogAt, vietQrEnabled, onBack, onSwitch }: { tab: Tab; online: boolean; catalogAt: number | null; vietQrEnabled: boolean; onBack: () => void; onSwitch: (tabId: number) => void }) {
  const money = useMoney()
  const menu = useMenu()
  const draft = useDraft((s) => (s.tabId === tab.id ? s.lines : NO_LINES))
  const [category, setCategory] = useState<number | null>(null)
  const [search, setSearch] = useState("")
  const [picking, setPicking] = useState<CatalogItem[] | null>(null)
  const [voiding, setVoiding] = useState<TabLine | null>(null)
  const [noting, setNoting] = useState<DraftLine | null>(null)
  const [dialog, setDialog] = useState<null | "bill" | "info" | "move" | "merge" | "cancel" | "tickets">(null)
  const [printing, setPrinting] = useState(false)

  const products = useQuery({ queryKey: ["menu-products", catalogAt], queryFn: () => db.products.toArray(), staleTime: Infinity })

  const categories = useMemo(() => {
    const all = menu.data?.categories ?? []
    const ids = new Set(all.map((c) => c.id))
    const used = new Set((products.data ?? []).flatMap((p) => p.categoryIds ?? []))
    return all
      .filter((c) => c.parentId == null || !ids.has(c.parentId))
      .filter((c) => [...withDescendants(all, c.id)].some((id) => used.has(id)))
      .sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name, "vi"))
  }, [menu.data, products.data])

  const tiles = useMemo(() => {
    let list = products.data ?? []
    if (category != null) {
      const ids = withDescendants(menu.data?.categories ?? [], category)
      list = list.filter((p) => (p.categoryIds ?? []).some((c) => ids.has(c)))
    }
    const words = fold(search).split(/\s+/).filter(Boolean)
    if (words.length) list = list.filter((p) => words.every((w) => fold(`${p.parentName ?? ""} ${p.name} ${p.sku ?? ""}`).includes(w)))
    return tilesOf(list)
  }, [products.data, category, search, menu.data])

  const add = ({ item, quantity, note, options }: ItemChoice) => {
    const name = item.parentName && !item.name.startsWith(item.parentName) ? `${item.parentName} - ${item.name}` : item.name
    drafts.add({ productId: item.id, name, unitPrice: priceNow(item) + options.reduce((s, o) => s + o.price, 0), quantity, note, options })
  }

  const pickTile = (tile: Tile) => {
    if (tile.items.length === 1 && !groupsFor(menu.data, tile.items[0]).length) add({ item: tile.items[0], quantity: 1, note: "", options: [] })
    else setPicking(tile.items)
  }

  // A round keeps its batch id until the server answered, so pressing "Gửi bếp" again after a lost answer adds nothing twice.
  const batch = useRef<{ key: string; id: string } | null>(null)
  const send = useMutation({
    mutationFn: async () => {
      const key = JSON.stringify(draft.map((l) => [l.productId, l.quantity, l.note, l.options.map((o) => o.optionId)]))
      if (batch.current?.key !== key) batch.current = { key, id: crypto.randomUUID() }
      return sendRound(tab.id, batch.current.id, draft)
    },
    onSuccess: async (change) => {
      batch.current = null
      await drafts.clear(tab.id)
      const failed = await printKitchenTickets(change.tickets.filter((x) => x.kind === TICKET_ORDER))
      if (!failed.length) toast.success(change.replayed ? t("These items were already sent to the kitchen.") : t("Sent to the kitchen."))
    },
  })

  const cancel = useMutation({
    mutationFn: (reason: string) => cancelTab(tab.id, reason || null),
    onSuccess: () => {
      setDialog(null)
      onBack()
    },
  })

  const prebill = async () => {
    setPrinting(true)
    try {
      await printPreBill(tab, { lines: [], customerId: tab.customerId, couponCode: null })
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setPrinting(false)
    }
  }

  const sentActive = tab.lines.filter((l) => l.quantity - l.voidedQuantity > 0)
  const draftTotal = draft.reduce((s, l) => s + lineTotal(l), 0)
  const remaining = tab.lines.reduce((s, l) => s + l.remaining, 0)
  const pendingPay = tab.pendingOrderIds.length > 0
  const offline = !online

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[11rem_1fr_24rem] xl:grid-cols-[13rem_1fr_28rem]">
      <nav className="flex min-h-0 flex-col gap-1 overflow-auto border-r p-2" aria-label={t("Menu categories")}>
        <Button variant="ghost" className="justify-start" onClick={onBack}>
          <ArrowLeftIcon data-icon="inline-start" />
          {t("Floor plan")}
        </Button>
        <div className="my-1 border-t" />
        {[{ id: null as number | null, name: t("All") }, ...categories].map((c) => (
          <Button key={c.id ?? "all"} variant={category === c.id ? "secondary" : "ghost"} className="h-auto min-h-11 justify-start text-left whitespace-normal" onClick={() => setCategory(c.id)}>
            {c.name}
          </Button>
        ))}
      </nav>

      <section className="flex min-h-0 flex-col gap-3 p-3">
        <InputGroup className="h-11">
          <InputGroupInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Search the menu…")} aria-label={t("Search the menu")} />
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          {search && (
            <InputGroupAddon align="inline-end">
              <Button variant="ghost" size="icon-sm" onClick={() => setSearch("")} aria-label={t("Clear")}>
                <XIcon />
              </Button>
            </InputGroupAddon>
          )}
        </InputGroup>
        {products.isPending ? (
          <Spinner className="mx-auto size-6" />
        ) : tiles.length ? (
          <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2 overflow-auto">
            {tiles.map((tile) => (
              <button
                key={tile.key}
                type="button"
                onClick={() => pickTile(tile)}
                className="flex flex-col overflow-hidden rounded-lg border bg-card text-left transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:bg-muted"
              >
                <ProductImage url={tile.image} className="aspect-4/3 w-full border-b" />
                <span className="flex flex-1 flex-col justify-between gap-1 p-2.5">
                  <span className="line-clamp-2 leading-snug font-medium">{tile.name}</span>
                  <span className="text-sm text-muted-foreground tabular-nums">{tile.items.length > 1 ? t("from {0}", [money(tile.from)]) : money(tile.from)}</span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="p-4 text-center text-muted-foreground">{search ? t("No matching items.") : t("No items in this category.")}</p>
        )}
      </section>

      <aside className="flex min-h-0 flex-col border-l bg-muted/30">
        <div className="flex items-start gap-2 border-b p-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-lg font-medium">{tab.label}</div>
            <div className="truncate text-xs text-muted-foreground">
              {[tab.type === TAB_DINE_IN ? t("{0} guests", [tab.guests]) : null, t("opened at {0}", [formatTime(tab.openedOn)]), tab.openedByName, tab.contactName, tab.contactPhone].filter(Boolean).join(" · ")}
            </div>
            {tab.deliveryAddress && <div className="truncate text-xs text-muted-foreground">{tab.deliveryAddress}</div>}
            {tab.note && <div className="truncate text-xs">{tab.note}</div>}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="icon-lg" aria-label={t("Order actions")} disabled={offline} />}>
              <EllipsisVerticalIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => setDialog("info")}>
                <UserRoundPenIcon />
                {t("Edit details")}
              </DropdownMenuItem>
              {tab.type === TAB_DINE_IN && (
                <DropdownMenuItem disabled={pendingPay} onClick={() => setDialog("move")}>
                  <ArrowRightLeftIcon />
                  {t("Move table")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem disabled={pendingPay || draft.length > 0} onClick={() => setDialog("merge")}>
                <CombineIcon />
                {t("Merge into another order")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDialog("tickets")}>
                <ChefHatIcon />
                {t("Kitchen tickets sent")}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" disabled={pendingPay || tab.paidOrderIds.length > 0 || remaining > 0} onClick={() => setDialog("cancel")}>
                <BanIcon />
                {t("Cancel order")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {sentActive.length > 0 && (
            <ul className="divide-y">
              {sentActive.map((line) => (
                <li key={line.id} className={cn("flex items-start gap-2 px-3 py-2", line.remaining === 0 && "text-muted-foreground")}>
                  <span className="w-8 shrink-0 pt-0.5 text-right font-medium tabular-nums">{line.quantity - line.voidedQuantity}×</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{line.name}</div>
                    {(line.options.length > 0 || line.note) && <div className="text-xs text-muted-foreground">{[...line.options.map((o) => `+ ${o.name}`), line.note && `“${line.note}”`].filter(Boolean).join(" · ")}</div>}
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {line.paidQuantity > 0 && <Badge variant="secondary">{t("{0} paid", [line.paidQuantity])}</Badge>}
                      {line.voidedQuantity > 0 && <Badge variant="outline">{t("{0} voided", [line.voidedQuantity])}</Badge>}
                    </div>
                  </div>
                  <span className="pt-0.5 tabular-nums">{money(line.unitPrice * (line.quantity - line.voidedQuantity))}</span>
                  <Button variant="ghost" size="icon" aria-label={t("Void item")} disabled={offline || line.remaining === 0} onClick={() => setVoiding(line)}>
                    <Trash2Icon />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {draft.length > 0 && (
            <div className="border-t-4 border-dashed border-primary/30">
              <div className="flex items-center gap-2 px-3 pt-2 text-xs font-medium text-primary uppercase">{t("Not sent to kitchen")}</div>
              <ul className="divide-y">
                {draft.map((line) => (
                  <li key={line.key} className="flex items-center gap-2 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate">{line.name}</div>
                      {(line.options.length > 0 || line.note) && <div className="text-xs text-muted-foreground">{[...line.options.map((o) => `+ ${o.name}`), line.note && `“${line.note}”`].filter(Boolean).join(" · ")}</div>}
                      <div className="text-xs text-muted-foreground tabular-nums">{money(lineTotal(line))}</div>
                    </div>
                    <Button variant="ghost" size="icon" aria-label={t("Note")} onClick={() => setNoting(line)}>
                      <PencilIcon />
                    </Button>
                    <Button variant="outline" size="icon" aria-label={t("Less")} onClick={() => drafts.setQuantity(line.key, line.quantity - 1)}>
                      {line.quantity === 1 ? <Trash2Icon /> : <MinusIcon />}
                    </Button>
                    <span className="w-6 text-center font-medium tabular-nums">{line.quantity}</span>
                    <Button variant="outline" size="icon" aria-label={t("More")} onClick={() => drafts.setQuantity(line.key, line.quantity + 1)}>
                      <PlusIcon />
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!sentActive.length && !draft.length && <p className="p-6 text-center text-muted-foreground">{t("Pick items on the left to add them to the order.")}</p>}
        </div>

        <div className="flex flex-col gap-2 border-t p-3">
          {pendingPay && <ErrorAlert error={t("A bill is waiting for a VietQR transfer.")} />}
          <ErrorAlert error={send.error instanceof NetworkError ? t("Not sure the kitchen got it. Press \"Send to kitchen\" again: the items are sent with the same id, so nothing is made twice.") : send.error} />
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 text-sm tabular-nums">
            <dt className="text-muted-foreground">{t("Left to pay (estimate)")}</dt>
            <dd className="text-right text-base font-medium">{money(tab.remainingTotal)}</dd>
            {draft.length > 0 && (
              <>
                <dt className="text-muted-foreground">{t("Not sent to kitchen")}</dt>
                <dd className="text-right">+{money(draftTotal)}</dd>
              </>
            )}
          </dl>
          {draft.length > 0 ? (
            <Button size="lg" className="h-14 text-base" disabled={offline || send.isPending} onClick={() => send.mutate()}>
              {send.isPending ? <Spinner data-icon="inline-start" /> : <SendIcon data-icon="inline-start" />}
              {t("Send to kitchen ({0} items)", [draft.reduce((s, l) => s + l.quantity, 0)])}
            </Button>
          ) : (
            <div className="grid grid-cols-[auto_1fr] gap-2">
              <Button variant="outline" size="lg" className="h-14" disabled={offline || remaining === 0 || printing} onClick={() => void prebill()}>
                {printing ? <Spinner data-icon="inline-start" /> : <PrinterIcon data-icon="inline-start" />}
                {t("Subtotal")}
              </Button>
              <Button size="lg" className="h-14 text-base" disabled={offline || remaining === 0} onClick={() => setDialog("bill")}>
                <ReceiptTextIcon data-icon="inline-start" />
                {t("Payment")}
              </Button>
            </div>
          )}
        </div>
      </aside>

      <ItemDialog items={picking} menu={menu.data} onOpenChange={(open) => !open && setPicking(null)} onAdd={add} />
      <VoidDialog tab={tab} line={voiding} onOpenChange={(open) => !open && setVoiding(null)} />
      <TextDialog
        open={!!noting}
        title={noting?.name ?? ""}
        label={t("Note for the kitchen")}
        initial={noting?.note ?? ""}
        confirm={t("Save")}
        onOpenChange={(open) => !open && setNoting(null)}
        onSubmit={(note) => {
          if (noting) drafts.setNote(noting.key, note)
          setNoting(null)
        }}
      />
      <TextDialog
        open={dialog === "cancel"}
        title={t("Cancel {0}?", [tab.label])}
        label={t("Reason")}
        required={tab.lines.length > 0}
        destructive
        confirm={t("Cancel order")}
        busy={cancel.isPending}
        error={cancel.error}
        onOpenChange={(open) => setDialog(open ? "cancel" : null)}
        onSubmit={(reason) => cancel.mutate(reason)}
      />
      <TabInfoDialog create={null} tab={dialog === "info" ? tab : null} onOpenChange={(open) => setDialog(open ? "info" : null)} />
      <MoveDialog tab={tab} open={dialog === "move"} onOpenChange={(open) => setDialog(open ? "move" : null)} />
      <MergeDialog tab={tab} open={dialog === "merge"} onOpenChange={(open) => setDialog(open ? "merge" : null)} onMerged={onSwitch} />
      <TicketsDialog tab={tab} open={dialog === "tickets"} onOpenChange={(open) => setDialog(open ? "tickets" : null)} />
      {dialog === "bill" && (
        <BillDialog
          tab={tab}
          open
          vietQrEnabled={vietQrEnabled}
          onOpenChange={(open) => setDialog(open ? "bill" : null)}
          onPaid={(closed) => {
            if (closed) {
              void drafts.clear(tab.id)
              onBack()
            }
          }}
        />
      )}
    </div>
  )
}
