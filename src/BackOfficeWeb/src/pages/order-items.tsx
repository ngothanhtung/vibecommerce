import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ListPlusIcon, LockIcon, TriangleAlertIcon, Undo2Icon, XIcon } from "lucide-react"
import { useEffect, useState } from "react"
import { useParams } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { useMoney } from "@/lib/format"
import { t, translateMessage } from "@/lib/i18n"
import { cn } from "cn"
import { Field, Section } from "@/components/common"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { NumberInput } from "@/components/number-input"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { ProductPickerDialog, ProductThumb } from "@/pages/products/linked-products"
import type { ProductLink } from "@/pages/products/parts"

/*
  "Sửa sản phẩm trong đơn": add, remove and change the quantities of an order that has not been handed to a carrier.
  The server works out every amount (api/orders/{id}/lines/preview), the page only holds what was typed.
*/

type LineView = {
  id: number | null
  productId: number
  name: string
  variation: string | null
  sku: string | null
  imageUrl: string | null
  unitPrice: number
  quantity: number
  oldQuantity: number
  discountAmount: number
  taxAmount: number
  total: number
  isLocked: boolean
  /** Units that can still be taken from stock besides those held for this order; null = stock not tracked. */
  available: number | null
}
type Totals = {
  subTotal: number
  lineDiscount: number
  orderDiscount: number
  maxOrderDiscount: number
  taxAmount: number
  shippingFee: number
  otherFees: number
  rewardPointsAmount: number
  giftCardAmount: number
  total: number
  oldTotal: number
  paid: number
}
type Editor = { problem: string | null; version: string; lines: LineView[]; totals: Totals }
/** A line as typed; `quantity` null while its box is empty. */
type Line = { id: number | null; productId: number; quantity: number | null; removed?: boolean; product: ProductLink; isLocked: boolean }

const toLine = (l: LineView): Line => ({
  id: l.id,
  productId: l.productId,
  quantity: l.quantity,
  isLocked: l.isLocked,
  product: { id: l.productId, name: [l.name, l.variation].filter(Boolean).join(" · "), isPublished: true, sku: l.sku, price: l.unitPrice, thumbnailImageUrl: l.imageUrl },
})

export function OrderItemsPage() {
  const { id } = useParams()
  const editor = useQuery({ queryKey: ["order", id, "lines"], queryFn: () => api<Editor>(`/api/orders/${id}/lines`), gcTime: 0, staleTime: Infinity })
  const title = t("Edit items")
  if (!editor.data) return <DialogLoading title={title} error={editor.error} />
  return <ItemsForm orderId={id!} title={title} data={editor.data} />
}

function ItemsForm({ orderId, title, data }: { orderId: string; title: string; data: Editor }) {
  const { close } = useRouteDialog()
  const money = useMoney()
  const queryClient = useQueryClient()
  const [lines, setLines] = useState<Line[]>(() => data.lines.map(toLine))
  const [discount, setDiscount] = useState<number | null>(null)
  const [shipping, setShipping] = useState<number | null>(null)
  const [note, setNote] = useState("")
  const [picking, setPicking] = useState(false)

  const kept = lines.filter((l) => !l.removed)
  const ready = kept.length > 0 && kept.every((l) => (l.quantity ?? 0) > 0)
  const changes = {
    version: data.version,
    lines: kept.map((l) => ({ id: l.id, productId: l.productId, quantity: l.quantity ?? 0 })),
    orderDiscount: discount,
    shippingFee: shipping,
  }
  const key = JSON.stringify(changes)
  const unchanged = JSON.stringify(data.lines.map((l) => [l.id, l.quantity])) === JSON.stringify(kept.map((l) => [l.id, l.quantity])) && discount === null && shipping === null

  // Ask for the amounts once typing pauses.
  const [asked, setAsked] = useState(key)
  useEffect(() => {
    const timer = setTimeout(() => setAsked(key), 300)
    return () => clearTimeout(timer)
  }, [key])
  const preview = useQuery({
    queryKey: ["order", orderId, "lines", "preview", asked],
    queryFn: () => api<Editor>(`/api/orders/${orderId}/lines/preview`, { method: "POST", json: JSON.parse(asked) }),
    enabled: !data.problem && ready && !unchanged,
    placeholderData: keepPreviousData,
    retry: false,
    gcTime: 0,
  })
  const current = unchanged ? data : (preview.data ?? data)
  const settled = unchanged || (!!preview.data && !preview.isPlaceholderData && !preview.error && asked === key)
  const totals = current.totals
  const viewOf = (line: Line) => current.lines.find((v) => (line.id ? v.id === line.id : !v.id && v.productId === line.productId))

  const save = useMutation({
    mutationFn: () => api(`/api/orders/${orderId}/lines`, { method: "PUT", json: { ...changes, note: note || null } }),
    onSuccess: () => {
      toast.success(t("Order updated"))
      queryClient.invalidateQueries({ queryKey: ["order", orderId] })
      for (const other of ["orders", "stocks", "products"]) queryClient.invalidateQueries({ queryKey: [other] })
      close()
    },
  })

  const setQuantity = (index: number, quantity: number | null) => setLines(lines.map((l, i) => (i === index ? { ...l, quantity } : l)))
  const difference = totals.total - totals.paid
  const row = (label: string, value: number, negative = false) => (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{negative && value ? `−${money(value)}` : money(value)}</dd>
    </div>
  )

  return (
    <DialogForm
      title={title}
      description={t("Order #{0}", [orderId])}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
      submitDisabled={!!data.problem || !ready || unchanged || !settled}
    >
      {data.problem ? (
        <Alert>
          <TriangleAlertIcon aria-hidden />
          <AlertDescription>{translateMessage(data.problem)}</AlertDescription>
        </Alert>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Section
            title={t("Products")}
            actions={
              <Button type="button" variant="outline" size="sm" onClick={() => setPicking(true)}>
                <ListPlusIcon aria-hidden /> {t("Add product")}
              </Button>
            }
          >
            <ul className="divide-y rounded-lg border">
              {lines.map((line, index) => {
                const view = viewOf(line)
                const old = data.lines.find((l) => l.id === line.id && line.id)?.quantity ?? 0
                const free = view?.available ?? null
                const short = !line.removed && free !== null && (line.quantity ?? 0) - old > free
                return (
                  <li key={line.id ?? `new-${line.productId}`} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                    <ProductThumb url={line.product.thumbnailImageUrl} />
                    <span className={cn("min-w-0 flex-1 basis-40", line.removed && "text-muted-foreground line-through")}>
                      <span className="block font-medium">{line.product.name}</span>
                      <span className="block text-muted-foreground tabular-nums">
                        {[line.product.sku, money(view?.unitPrice ?? line.product.price ?? 0), line.id ? null : t("Added")].filter(Boolean).join(" · ")}
                      </span>
                      {short ? <span className="block text-destructive">{t("Only {0} more in stock", [Math.max(free, 0)])}</span> : null}
                    </span>
                    {line.removed ? (
                      <Button type="button" variant="ghost" size="sm" onClick={() => setLines(lines.map((l, i) => (i === index ? { ...l, removed: false } : l)))}>
                        <Undo2Icon aria-hidden /> {t("Keep")}
                      </Button>
                    ) : line.isLocked ? (
                      <span className="inline-flex items-center gap-1.5 text-muted-foreground" title={t("The gift card has been issued and cannot be changed")}>
                        <LockIcon className="size-3.5" aria-hidden /> × {line.quantity}
                      </span>
                    ) : (
                      <span className="ml-auto flex items-center gap-3">
                        <NumberInput
                          className="w-20 text-right"
                          aria-label={t("Quantity of {0}", [line.product.name])}
                          aria-invalid={!line.quantity || short}
                          decimals={0}
                          min={1}
                          value={line.quantity}
                          onValueChange={(quantity) => setQuantity(index, quantity)}
                        />
                        <span className="w-28 text-right font-medium tabular-nums">{view && !preview.error ? money(view.total) : "—"}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={t("Remove {0}", [line.product.name])}
                          onClick={() => setLines(line.id ? lines.map((l, i) => (i === index ? { ...l, removed: true } : l)) : lines.filter((_, i) => i !== index))}
                        >
                          <XIcon />
                        </Button>
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
            <p className="text-sm text-muted-foreground">
              {t("Items already ordered keep their price; added ones use today's selling price. Held stock, reward points and commission follow the order.")}
            </p>
            <ProductPickerDialog
              open={picking}
              onOpenChange={setPicking}
              title={t("Add product")}
              description={t("Products on sale. A product with options is listed once per variant.")}
              orderable
              value={kept.map((l) => l.product)}
              onConfirm={(next) => {
                const wanted = new Set(next.map((p) => p.id))
                const existing = lines.filter((l) => l.id || wanted.has(l.productId)).map((l) => ({ ...l, removed: !l.isLocked && !wanted.has(l.productId) }))
                const added = next.filter((p) => !existing.some((l) => l.productId === p.id))
                setLines([...existing, ...added.map((product): Line => ({ id: null, productId: product.id, quantity: 1, product, isLocked: false }))])
                setPicking(false)
              }}
            />
          </Section>

          <Section title={t("Total amount")}>
            {preview.error && !unchanged ? (
              <Alert variant="destructive">
                <TriangleAlertIcon aria-hidden />
                <AlertDescription>{preview.error.message}</AlertDescription>
              </Alert>
            ) : null}
            {!ready ? (
              <p className="text-sm text-muted-foreground">{t("An order needs at least one item, each with a quantity of 1 or more.")}</p>
            ) : null}
            <Field label={t("Order discount")} htmlFor="order-discount" hint={discount === null && totals.orderDiscount ? t("Shrinks with the goods when items are removed; type to change it.") : undefined}>
              <NumberInput id="order-discount" money min={0} value={discount ?? totals.orderDiscount} onValueChange={(value) => setDiscount(value ?? 0)} />
            </Field>
            <Field label={t("Shipping fee")} htmlFor="order-shipping">
              <NumberInput id="order-shipping" money min={0} value={shipping ?? totals.shippingFee} onValueChange={(value) => setShipping(value ?? 0)} />
            </Field>
            <dl className={cn("grid gap-2 border-t pt-4 text-sm transition-opacity", !settled && "opacity-50")} aria-busy={!settled}>
              {row(t("Goods"), totals.subTotal)}
              {totals.lineDiscount ? row(t("Item discounts"), totals.lineDiscount, true) : null}
              {totals.orderDiscount ? row(t("Order discount"), totals.orderDiscount, true) : null}
              {totals.taxAmount ? row(t("Tax"), totals.taxAmount) : null}
              {row(t("Shipping"), totals.shippingFee)}
              {totals.otherFees ? row(t("Other fees"), totals.otherFees) : null}
              {totals.rewardPointsAmount ? row(t("Paid with reward points"), totals.rewardPointsAmount, true) : null}
              {totals.giftCardAmount ? row(t("Paid with gift cards"), totals.giftCardAmount, true) : null}
              <div className="flex justify-between gap-4 border-t pt-2 font-medium">
                <dt>{t("New total")}</dt>
                <dd className="tabular-nums">{money(totals.total)}</dd>
              </div>
              {row(t("Old total"), totals.oldTotal)}
              {totals.paid ? (
                <>
                  {row(t("Paid by the customer"), totals.paid)}
                  <div className="flex justify-between gap-4 font-medium">
                    <dt>{difference >= 0 ? t("Still to collect") : t("To give back")}</dt>
                    <dd className={cn("tabular-nums", difference < 0 && "text-destructive")}>{money(Math.abs(difference))}</dd>
                  </div>
                </>
              ) : null}
            </dl>
            {totals.paid && difference < 0 ? (
              <p className="text-sm text-muted-foreground">{t("After saving, use “Refund” on the order to give the difference back.")}</p>
            ) : null}
            <Field label={t("Reason")} htmlFor="order-edit-note" hint={t("Written to the order's history.")}>
              <Textarea id="order-edit-note" rows={2} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} />
            </Field>
          </Section>
        </div>
      )}
    </DialogForm>
  )
}
