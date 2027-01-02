import { useEffect, useMemo, useState, type FormEvent } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { MinusIcon, PlusIcon, PrinterIcon } from "lucide-react"
import { ErrorAlert } from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { priceNow } from "@/lib/catalog"
import type { CatalogItem, DraftOption } from "@/lib/db"
import { formatTime, useMoney } from "@/lib/format"
import { t } from "@/lib/i18n"
import { printKitchenTickets } from "@/lib/kitchen"
import {
  choiceProblem,
  groupsFor,
  mergeTab,
  moveTab,
  openTab,
  reprintTicket,
  TAB_DELIVERY,
  TAB_DINE_IN,
  TAB_TAKEAWAY,
  TICKET_MOVE,
  TICKET_VOID,
  tabTickets,
  updateTab,
  useFloor,
  voidLine,
  type Menu,
  type Tab,
  type TabLine,
} from "@/lib/restaurant"

/** Quantity with big − / + buttons (touch screens). */
export function Stepper({ value, min = 1, max, onChange, label }: { value: number; min?: number; max?: number; onChange: (value: number) => void; label?: string }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <Button type="button" variant="outline" size="icon-lg" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={t("Less")}>
        <MinusIcon />
      </Button>
      <span className="w-10 text-center text-lg font-medium tabular-nums">{value}</span>
      <Button type="button" variant="outline" size="icon-lg" disabled={max != null && value >= max} onClick={() => onChange(value + 1)} aria-label={t("More")}>
        <PlusIcon />
      </Button>
    </div>
  )
}

const newTabTitle = (type: number, tableName: string) => (type === TAB_DELIVERY ? t("Delivery order") : type === TAB_TAKEAWAY ? t("Takeaway order") : t("Open table {0}", [tableName]))

export type NewTab = { type: number; tableId: number | null; tableName: string | null; seats: number }

/** Opens a tab (guests; contact for takeaway/delivery), or edits the details of an open one. */
export function TabInfoDialog({ create, tab, onOpenChange, onOpened }: { create: NewTab | null; tab: Tab | null; onOpenChange: (open: boolean) => void; onOpened?: (tab: Tab) => void }) {
  const open = !!create || !!tab
  const type = create?.type ?? tab?.type ?? TAB_DINE_IN
  const [form, setForm] = useState({ guests: 2 as number | null, contactName: "", contactPhone: "", deliveryAddress: "", note: "" })
  useEffect(() => {
    if (create) setForm({ guests: create.type === TAB_DINE_IN ? Math.min(Math.max(create.seats, 1), 4) : 1, contactName: "", contactPhone: "", deliveryAddress: "", note: "" })
    else if (tab) setForm({ guests: tab.guests, contactName: tab.contactName ?? "", contactPhone: tab.contactPhone ?? "", deliveryAddress: tab.deliveryAddress ?? "", note: tab.note ?? "" })
  }, [create, tab])

  const save = useMutation({
    mutationFn: async () => {
      const details = {
        guests: Math.max(form.guests ?? 1, 1),
        contactName: form.contactName.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
        deliveryAddress: form.deliveryAddress.trim() || null,
        note: form.note.trim() || null,
      }
      return tab ? updateTab(tab.id, { ...details, customerId: tab.customerId }) : openTab({ ...details, type, tableId: create?.tableId ?? null })
    },
    onSuccess: (saved) => {
      onOpenChange(false)
      if (!tab) onOpened?.(saved)
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }

  const title = tab ? t("{0} details", [tab.label]) : newTabTitle(type, create?.tableName ?? "")
  return (
    <Dialog open={open} onOpenChange={(next) => !save.isPending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {type === TAB_DELIVERY && <DialogDescription>{t("Deliveries need the recipient's name, phone and address.")}</DialogDescription>}
        </DialogHeader>
        <form id="tab-info" onSubmit={submit}>
          <FieldGroup>
            {type === TAB_DINE_IN && (
              <Field>
                <FieldLabel>{t("Guests")}</FieldLabel>
                <Stepper value={form.guests ?? 1} max={99} onChange={(guests) => setForm((f) => ({ ...f, guests }))} label={t("Guests")} />
              </Field>
            )}
            {type !== TAB_DINE_IN && (
              <>
                <Field>
                  <FieldLabel htmlFor="contact-name">{t("Customer name")}</FieldLabel>
                  <Input id="contact-name" value={form.contactName} onChange={(e) => setForm((f) => ({ ...f, contactName: e.target.value }))} maxLength={200} autoFocus />
                </Field>
                <Field>
                  <FieldLabel htmlFor="contact-phone">{t("Phone number")}</FieldLabel>
                  <Input id="contact-phone" inputMode="tel" value={form.contactPhone} onChange={(e) => setForm((f) => ({ ...f, contactPhone: e.target.value }))} maxLength={30} />
                </Field>
              </>
            )}
            {type === TAB_DELIVERY && (
              <Field>
                <FieldLabel htmlFor="address">{t("Delivery address")}</FieldLabel>
                <Textarea id="address" value={form.deliveryAddress} onChange={(e) => setForm((f) => ({ ...f, deliveryAddress: e.target.value }))} maxLength={500} rows={2} />
              </Field>
            )}
            <Field>
              <FieldLabel htmlFor="tab-note">{t("Note")}</FieldLabel>
              <Input id="tab-note" value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} maxLength={500} />
            </Field>
          </FieldGroup>
        </form>
        <ErrorAlert error={save.error} />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="lg" disabled={save.isPending} />}>{t("Cancel")}</DialogClose>
          <Button type="submit" form="tab-info" size="lg" disabled={save.isPending}>
            {save.isPending && <Spinner data-icon="inline-start" />}
            {tab ? t("Save") : t("Open order")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export type ItemChoice = { item: CatalogItem; quantity: number; note: string; options: DraftOption[] }

/**
 * A menu item before it goes on the draft: the variant (size…) when the dish has several, its options (required
 * groups first), a note for the kitchen and the quantity.
 */
export function ItemDialog({ items, menu, onOpenChange, onAdd }: { items: CatalogItem[] | null; menu: Menu | undefined; onOpenChange: (open: boolean) => void; onAdd: (choice: ItemChoice) => void }) {
  const money = useMoney()
  const [itemId, setItemId] = useState<number | null>(null)
  const [chosen, setChosen] = useState<DraftOption[]>([])
  const [note, setNote] = useState("")
  const [quantity, setQuantity] = useState(1)
  const [tried, setTried] = useState(false)
  useEffect(() => {
    if (items) {
      setItemId(items.length === 1 ? items[0].id : null)
      setChosen([])
      setNote("")
      setQuantity(1)
      setTried(false)
    }
  }, [items])

  const item = items?.find((i) => i.id === itemId) ?? null
  const groups = useMemo(() => (item ? groupsFor(menu, item) : []), [menu, item])
  const problem = item ? choiceProblem(groups, chosen) : null
  const unit = item ? priceNow(item) + chosen.reduce((sum, o) => sum + o.price, 0) : 0

  const toggle = (groupId: number, option: { id: number; name: string; productId: number | null; price: number }, single: boolean) => {
    setChosen((current) => {
      const has = current.some((c) => c.optionId === option.id)
      const others = single ? current.filter((c) => c.groupId !== groupId) : current
      return has ? current.filter((c) => c.optionId !== option.id) : [...others, { groupId, optionId: option.id, name: option.name, productId: option.productId, price: option.price }]
    })
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (!item || problem) return
    onAdd({ item, quantity, note: note.trim(), options: chosen })
    onOpenChange(false)
  }

  const parentName = items?.[0]?.parentName
  return (
    <Dialog open={!!items} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{item?.name ?? parentName ?? ""}</DialogTitle>
          {item && <DialogDescription className="tabular-nums">{money(unit)}</DialogDescription>}
        </DialogHeader>
        <form id="item-choice" onSubmit={submit} className="-mx-4 overflow-y-auto px-4">
          <FieldGroup>
            {items && items.length > 1 && (
              <FieldSet>
                <FieldLegend variant="label">{t("Choose a variant")}</FieldLegend>
                <ToggleGroup value={itemId != null ? [String(itemId)] : []} onValueChange={(v) => (setItemId(v[0] ? Number(v[0]) : null), setChosen([]))} variant="outline" className="flex-wrap" spacing={2}>
                  {items.map((v) => (
                    <ToggleGroupItem key={v.id} value={String(v.id)} className="h-auto min-h-12 flex-col px-4 py-2">
                      <span>{v.name.startsWith(v.parentName ?? "\u0000") ? v.name.slice((v.parentName ?? "").length).replace(/^[\s-]+/, "") || v.name : v.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{money(priceNow(v))}</span>
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                {tried && !item && <FieldDescription className="text-destructive">{t("Choose a variant.")}</FieldDescription>}
              </FieldSet>
            )}
            {groups.map((group) => {
              const single = group.maxSelect === 1
              const picked = chosen.filter((c) => c.groupId === group.id).map((c) => String(c.optionId))
              const rule =
                group.minSelect > 0 && group.maxSelect === group.minSelect
                  ? t("Choose {0}", [group.minSelect])
                  : group.minSelect > 0
                    ? t("Choose at least {0}", [group.minSelect])
                    : group.maxSelect > 0
                      ? t("Up to {0}", [group.maxSelect])
                      : t("Optional")
              const wrong = tried && problem?.groupId === group.id
              return (
                <FieldSet key={group.id} data-invalid={wrong || undefined}>
                  <FieldLegend variant="label" className="flex items-center gap-2">
                    {group.name}
                    <Badge variant={group.minSelect > 0 ? "secondary" : "outline"}>{rule}</Badge>
                  </FieldLegend>
                  <ToggleGroup value={picked} multiple={!single} variant="outline" className="flex-wrap" spacing={2}>
                    {group.options.map((option) => (
                      <ToggleGroupItem key={option.id} value={String(option.id)} className="h-auto min-h-11 px-4" onClick={() => toggle(group.id, option, single)}>
                        {option.name}
                        {option.price > 0 && <span className="text-xs text-muted-foreground tabular-nums">+{money(option.price)}</span>}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  {wrong && <FieldDescription className="text-destructive">{problem?.kind === "too-many" ? t("Too many choices.") : t("This group is required.")}</FieldDescription>}
                </FieldSet>
              )
            })}
            <Field>
              <FieldLabel htmlFor="item-note">{t("Note for the kitchen")}</FieldLabel>
              <Input id="item-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t("Less spicy, no onion…")} />
            </Field>
            <Field orientation="horizontal" className="justify-between">
              <FieldLabel>{t("Quantity")}</FieldLabel>
              <Stepper value={quantity} max={999} onChange={setQuantity} label={t("Quantity")} />
            </Field>
          </FieldGroup>
        </form>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="lg" />}>{t("Cancel")}</DialogClose>
          <Button type="submit" form="item-choice" size="lg">
            {t("Add · {0}", [money(unit * quantity)])}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const voidReasons = () => [t("Customer changed order"), t("Wrong item served"), t("Sold out"), t("Customer cancelled")]

/** Takes sent items off the tab (reason required); the kitchen gets a "HUỶ MÓN" ticket. */
export function VoidDialog({ tab, line, onOpenChange }: { tab: Tab; line: TabLine | null; onOpenChange: (open: boolean) => void }) {
  const [quantity, setQuantity] = useState(1)
  const [reason, setReason] = useState("")
  useEffect(() => {
    if (line) {
      setQuantity(line.remaining)
      setReason("")
    }
  }, [line])
  const submit = useMutation({
    mutationFn: () => voidLine(tab.id, line!.id, quantity, reason.trim()),
    onSuccess: (change) => {
      onOpenChange(false)
      void printKitchenTickets(change.tickets.filter((x) => x.kind === TICKET_VOID))
    },
  })
  return (
    <Dialog open={!!line} onOpenChange={(next) => !submit.isPending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("Void items sent to the kitchen")}</DialogTitle>
          <DialogDescription>{line?.name}</DialogDescription>
        </DialogHeader>
        <form
          id="void-line"
          onSubmit={(event) => {
            event.preventDefault()
            if (reason.trim()) submit.mutate()
          }}
        >
          <FieldGroup>
            <Field orientation="horizontal" className="justify-between">
              <FieldLabel>{t("Quantity to void")}</FieldLabel>
              <Stepper value={quantity} max={line?.remaining ?? 1} onChange={setQuantity} />
            </Field>
            <Field>
              <FieldLabel htmlFor="void-reason">{t("Reason")}</FieldLabel>
              <div className="flex flex-wrap gap-2">
                {voidReasons().map((r) => (
                  <Button key={r} type="button" variant={reason === r ? "secondary" : "outline"} onClick={() => setReason(r)}>
                    {r}
                  </Button>
                ))}
              </div>
              <Input id="void-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
            </Field>
          </FieldGroup>
        </form>
        <ErrorAlert error={submit.error} />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="lg" disabled={submit.isPending} />}>{t("Back")}</DialogClose>
          <Button type="submit" form="void-line" variant="destructive" size="lg" disabled={!reason.trim() || submit.isPending}>
            {submit.isPending && <Spinner data-icon="inline-start" />}
            {t("Void item")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** A short text asked before an action (note of a draft item, reason of a cancelled tab). */
export function TextDialog({
  open,
  title,
  label,
  initial = "",
  required,
  confirm,
  destructive,
  busy,
  error,
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  title: string
  label: string
  initial?: string
  required?: boolean
  confirm: string
  destructive?: boolean
  busy?: boolean
  error?: unknown
  onOpenChange: (open: boolean) => void
  onSubmit: (text: string) => void
}) {
  const [text, setText] = useState(initial)
  useEffect(() => {
    if (open) setText(initial)
  }, [open, initial])
  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          id="text-dialog"
          onSubmit={(event) => {
            event.preventDefault()
            if (!required || text.trim()) onSubmit(text.trim())
          }}
        >
          <Field>
            <FieldLabel htmlFor="text-dialog-input">{label}</FieldLabel>
            <Input id="text-dialog-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} autoFocus />
          </Field>
        </form>
        <ErrorAlert error={error} />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="lg" disabled={busy} />}>{t("Back")}</DialogClose>
          <Button type="submit" form="text-dialog" size="lg" variant={destructive ? "destructive" : "default"} disabled={busy || (required && !text.trim())}>
            {busy && <Spinner data-icon="inline-start" />}
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Moves a dine-in tab to a free table; the kitchen is told where the dishes go now. */
export function MoveDialog({ tab, open, onOpenChange }: { tab: Tab; open: boolean; onOpenChange: (open: boolean) => void }) {
  const floor = useFloor(open)
  const free = (floor.data?.tables ?? []).filter((x) => !x.tab)
  const move = useMutation({
    mutationFn: (tableId: number) => moveTab(tab.id, tableId),
    onSuccess: (change) => {
      onOpenChange(false)
      void printKitchenTickets(change.tickets.filter((x) => x.kind === TICKET_MOVE))
    },
  })
  return (
    <Dialog open={open} onOpenChange={(next) => !move.isPending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("Move {0} to another table", [tab.label])}</DialogTitle>
          <DialogDescription>{t("Only free tables are listed.")}</DialogDescription>
        </DialogHeader>
        {floor.isPending ? (
          <Spinner className="mx-auto size-6" />
        ) : free.length ? (
          <div className="grid max-h-96 grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2 overflow-auto">
            {free.map((table) => (
              <Button key={table.id} variant="outline" className="h-16 flex-col" disabled={move.isPending} onClick={() => move.mutate(table.id)}>
                <span className="text-base font-medium">{table.name}</span>
                <span className="text-xs text-muted-foreground">{t("{0} seats", [table.seats])}</span>
              </Button>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">{t("No free tables.")}</p>
        )}
        <ErrorAlert error={move.error} />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="lg" disabled={move.isPending} />}>{t("Close")}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Moves every item of this tab onto another open tab (two tables eating together); this tab closes. */
export function MergeDialog({ tab, open, onOpenChange, onMerged }: { tab: Tab; open: boolean; onOpenChange: (open: boolean) => void; onMerged: (intoTabId: number) => void }) {
  const money = useMoney()
  const floor = useFloor(open)
  const targets = [...(floor.data?.tables ?? []).flatMap((x) => (x.tab ? [x.tab] : [])), ...(floor.data?.otherTabs ?? [])].filter((x) => x.id !== tab.id)
  const merge = useMutation({
    mutationFn: (intoTabId: number) => mergeTab(tab.id, intoTabId),
    onSuccess: (change) => {
      onOpenChange(false)
      onMerged(change.tab.id)
    },
  })
  return (
    <Dialog open={open} onOpenChange={(next) => !merge.isPending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("Merge {0} into another order", [tab.label])}</DialogTitle>
          <DialogDescription>{t("The items of this order move to the chosen one; this order closes.")}</DialogDescription>
        </DialogHeader>
        {floor.isPending ? (
          <Spinner className="mx-auto size-6" />
        ) : targets.length ? (
          <ItemGroup className="max-h-96 overflow-auto">
            {targets.map((x) => (
              <Item key={x.id} variant="outline" render={<button type="button" disabled={merge.isPending} />} className="min-h-12 text-left" onClick={() => merge.mutate(x.id)}>
                <ItemContent>
                  <ItemTitle>{x.label}</ItemTitle>
                  <ItemDescription>{t("{0} items · opened at {1}", [x.itemCount, formatTime(x.openedOn)])}</ItemDescription>
                </ItemContent>
                <ItemActions className="tabular-nums">{money(x.remainingTotal)}</ItemActions>
              </Item>
            ))}
          </ItemGroup>
        ) : (
          <p className="text-muted-foreground">{t("No other open orders.")}</p>
        )}
        <ErrorAlert error={merge.error} />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="lg" disabled={merge.isPending} />}>{t("Close")}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const ticketKind = (kind: number) => (kind === TICKET_VOID ? t("Void item") : kind === TICKET_MOVE ? t("Move table") : t("Take order"))

/** Kitchen tickets of the tab, to print one again (paper jam, printer off). */
export function TicketsDialog({ tab, open, onOpenChange }: { tab: Tab; open: boolean; onOpenChange: (open: boolean) => void }) {
  const tickets = useQuery({ queryKey: ["tickets", tab.id], queryFn: () => tabTickets(tab.id), enabled: open })
  const reprint = useMutation({
    mutationFn: async (ticketId: number) => {
      const ticket = await reprintTicket(ticketId)
      const failed = await printKitchenTickets([ticket], true)
      if (failed.length) throw new Error(t("Could not print the kitchen ticket."))
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("Kitchen tickets of {0}", [tab.label])}</DialogTitle>
        </DialogHeader>
        {tickets.isPending ? (
          <Spinner className="mx-auto size-6" />
        ) : tickets.data?.length ? (
          <ItemGroup className="max-h-96 overflow-auto">
            {tickets.data.map((ticket) => (
              <Item key={ticket.id} variant="outline">
                <ItemContent>
                  <ItemTitle>
                    {ticketKind(ticket.kind)} · {ticket.stationName ?? t("Kitchen")}
                  </ItemTitle>
                  <ItemDescription>
                    {ticket.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")} · {ticket.createdOn.slice(11, 16)}
                    {ticket.printCount > 1 ? ` · ${t("printed {0} times", [ticket.printCount])}` : ""}
                  </ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button variant="outline" size="icon-lg" aria-label={t("Reprint")} disabled={reprint.isPending} onClick={() => reprint.mutate(ticket.id)}>
                    <PrinterIcon />
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        ) : (
          <p className="text-muted-foreground">{t("Nothing sent to the kitchen yet.")}</p>
        )}
        <ErrorAlert error={tickets.error ?? reprint.error} />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="lg" />}>{t("Close")}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
