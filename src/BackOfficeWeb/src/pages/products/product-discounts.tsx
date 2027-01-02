import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ExternalLinkIcon, ListPlusIcon, PlusIcon, SearchIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { dialogBody, dialogHeaderBar } from "@/lib/dialog"
import { EmptyState } from "@/components/common"
import { formatDateTime, useMoney } from "@/lib/format"
import { locale, t } from "@/lib/i18n"
import { useCan, Can } from "@/lib/session"
import { DetailBody, DetailList, DetailRow, DetailSection } from "@/components/detail-section"
import { StatusDot, type StatusTone } from "@/components/status"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { ProductDiscountSummary } from "./discount-summaries"

/*
  Discounts reaching a product (products / categories / brands discounts, matched like the cart does), for the
  product detail ("Giảm giá" section) and the product list ("Giảm giá" column). Admin only: GET api/product-discounts.
*/

type DiscountStatus = 0 | 1 | 2 | 3 | 4 // Active, Scheduled, Expired, Disabled, UsedUp

type ProductDiscountRow = {
  id: number
  name: string
  discountType: number
  status: DiscountStatus
  matchedBy: "product" | "category" | "brand"
  matchedName: string | null
  viaSubCategory: boolean
  usePercentage: boolean
  discountPercentage: number
  discountAmount: number
  maxDiscountAmount: number | null
  maxDiscountedQuantity: number | null
  isCumulative: boolean
  couponCode: string | null
  customerGroups: string[]
  minOrderSubTotal: number | null
  discountLimitation: number
  limitationTimes: number
  usageCount: number
  startOn: string | null
  endOn: string | null
  amountAtMinPrice: number
  amountAtMaxPrice: number
  isConditional: boolean
  isApplied: boolean
}

type ProductDiscountInfo = {
  productId: number
  minPrice: number
  maxPrice: number
  variantCount: number
  onSale: boolean
  discounts: ProductDiscountRow[]
  automaticAtMinPrice: number
  automaticAtMaxPrice: number
}


const STATUS: Record<DiscountStatus, { tone: StatusTone; label: string }> = {
  0: { tone: "green", label: t("Running") },
  1: { tone: "amber", label: t("Scheduled") },
  2: { tone: "grey", label: t("Expired") },
  3: { tone: "grey", label: t("Not enabled") },
  4: { tone: "red", label: t("Limit reached") },
}

const percentFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
const percent = (value: number) => `${percentFormat.format(value)}%`
const percentOf = (amount: number, price: number) => (price > 0 ? (amount / price) * 100 : 0)

/** "a" or "a – b" (ascending) when variants have different prices. */
function range(a: number, b: number, format: (value: number) => string) {
  const [low, high] = a <= b ? [a, b] : [b, a]
  return format(low) === format(high) ? format(low) : `${format(low)} – ${format(high)}`
}

const matchedLabel = (row: ProductDiscountRow) =>
  row.matchedBy === "product"
    ? t("Via product: {0}", [row.matchedName ?? ""])
    : row.matchedBy === "brand"
      ? t("Via brand: {0}", [row.matchedName ?? ""])
      : row.viaSubCategory
        ? t("Via category: {0} (with subcategories)", [row.matchedName ?? ""])
        : t("Via category: {0}", [row.matchedName ?? ""])

type Terms = { usePercentage: boolean; discountPercentage: number; discountAmount: number; maxDiscountAmount: number | null }

/** "20%", "20%, tối đa 100.000 ₫" or "50.000 ₫ / sản phẩm". */
const termsText = (row: Terms, money: (value: number) => string) =>
  row.usePercentage
    ? row.maxDiscountAmount !== null
      ? t("{0}, at most {1}", [percent(row.discountPercentage), money(row.maxDiscountAmount)])
      : percent(row.discountPercentage)
    : t("{0} / unit", [money(row.discountAmount)])

const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase()

/** GET api/product-discounts/{id}/assignable: an "assigned to products" discount and whether it lists the product. */
type DiscountOption = Terms & {
  id: number
  name: string
  status: DiscountStatus
  couponCode: string | null
  startOn: string | null
  endOn: string | null
  productCount: number
  assigned: boolean
}

/**
 * Picks the "assigned to products" discounts that list the product (search box + checkbox table); saving adds the
 * product to the ticked ones and removes it from the others. Category / brand discounts reach the product through
 * its category or brand, so they are not offered here.
 */
function DiscountPickerDialog({ productId, open, onOpenChange }: { productId: number; open: boolean; onOpenChange: (open: boolean) => void }) {
  const money = useMoney()
  const queryClient = useQueryClient()
  const [term, setTerm] = useState("")
  const [picked, setPicked] = useState<number[] | null>(null)
  const [wasOpen, setWasOpen] = useState(open)
  const options = useQuery({
    queryKey: ["product-discounts", productId, "assignable"],
    queryFn: () => api<DiscountOption[]>(`/api/product-discounts/${productId}/assignable`),
    enabled: open,
  })
  const save = useMutation({
    mutationFn: (cartRuleIds: number[]) => api(`/api/product-discounts/${productId}/assigned`, { method: "PUT", json: { cartRuleIds } }),
    onSuccess: () => {
      toast.success(t("Product discounts updated"))
      void queryClient.invalidateQueries({ queryKey: ["product-discounts"] })
      void queryClient.invalidateQueries({ queryKey: ["cart-rules"] })
      onOpenChange(false)
    },
  })

  // Each time the dialog opens, start from the saved selection and an empty search (adjusting state while rendering).
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setPicked(null)
      setTerm("")
    }
  }

  const all = options.data ?? []
  const selected = picked ?? all.filter((x) => x.assigned).map((x) => x.id)
  const query = fold(term.trim())
  const rows = query ? all.filter((x) => fold(`${x.name} ${x.couponCode ?? ""}`).includes(query)) : all
  const toggle = (id: number, on: boolean) => setPicked(on ? [...selected.filter((x) => x !== id), id] : selected.filter((x) => x !== id))
  const title = t("Pick discounts for this product")

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-3xl">
        <DialogHeader className={dialogHeaderBar}>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {t("Discounts assigned to products. Category and brand discounts apply through the product's category and brand.")}
          </DialogDescription>
        </DialogHeader>
        <div className={`${dialogBody} grid content-start gap-3`}>
          <InputGroup>
            <InputGroupInput autoFocus aria-label={t("Search by name or code")} placeholder={t("Search by name or code…")} value={term} onChange={(e) => setTerm(e.target.value)} />
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
          </InputGroup>
          <div className="overflow-hidden rounded-lg border bg-background">
            {options.isLoading ? (
              <p className="p-4 text-sm text-muted-foreground">{t("Loading…")}</p>
            ) : rows.length ? (
              <Table aria-label={title}>
                <TableHeader>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableHead className="w-10 pl-4">
                      <span className="sr-only">{t("Select")}</span>
                    </TableHead>
                    <TableHead>{t("Discount")}</TableHead>
                    <TableHead>{t("Discount value")}</TableHead>
                    <TableHead>{t("Status")}</TableHead>
                    <TableHead className="pr-4 text-right">{t("Products")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="pl-4 align-top">
                        <Checkbox
                          id={`discount-${row.id}`}
                          aria-label={t("Choose {0}", [row.name])}
                          checked={selected.includes(row.id)}
                          onCheckedChange={(on) => toggle(row.id, Boolean(on))}
                        />
                      </TableCell>
                      <TableCell className="align-top whitespace-normal">
                        <label htmlFor={`discount-${row.id}`} className="cursor-pointer font-medium">
                          {row.name}
                        </label>
                        {row.couponCode ? <span className="block text-xs text-muted-foreground">{t("Needs code {0}", [row.couponCode])}</span> : null}
                      </TableCell>
                      <TableCell className="align-top tabular-nums">{termsText(row, money)}</TableCell>
                      <TableCell className="align-top">
                        <StatusDot tone={STATUS[row.status].tone}>{STATUS[row.status].label}</StatusDot>
                        {row.startOn || row.endOn ? (
                          <span className="block text-xs text-muted-foreground tabular-nums">
                            {row.startOn ? formatDateTime(row.startOn) : t("Immediately")} → {row.endOn ? formatDateTime(row.endOn) : t("No end")}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="pr-4 text-right align-top tabular-nums">{row.productCount.toLocaleString(locale)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <EmptyState
                title={term ? t("Nothing found.") : t("No discount is assigned to products yet.")}
                description={term ? t("Try another search term.") : t("Click “Create discount” to add one.")}
              />
            )}
          </div>
        </div>
        <DialogFooter>
          <p className="text-sm text-muted-foreground sm:mr-auto sm:self-center">{t("{0} selected", [selected.length])}</p>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t("Cancel")}
          </Button>
          <Button type="button" disabled={!options.data || save.isPending} onClick={() => save.mutate(selected)}>
            {t("Save selection")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The discounts of one product (staff with discounts.view; the section and the price rows share the query). */
function useProductDiscountInfo(productId: number) {
  const can = useCan()
  const enabled = can("discounts.view")
  const query = useQuery({
    queryKey: ["product-discounts", productId],
    queryFn: () => api<ProductDiscountInfo>(`/api/product-discounts/${productId}`),
    enabled,
  })
  return { enabled, query }
}

/**
 * Read-only rows for the product's "Price" section when discounts are running or scheduled: what every shopper
 * gets now and the price after it (details in the "Discount" section).
 */
export function PriceDiscountRows({ productId }: { productId: number }) {
  const money = useMoney()
  const { enabled, query } = useProductDiscountInfo(productId)
  const info = query.data
  if (!enabled || !info) return null
  const active = info.discounts.filter((x) => x.status === 0)
  const scheduled = info.discounts.filter((x) => x.status === 1).length
  const conditional = active.filter((x) => x.isConditional).length
  if (!active.length && !scheduled) return null

  const automatic = info.automaticAtMinPrice > 0 || info.automaticAtMaxPrice > 0
  const applied = active.filter((x) => x.isApplied).map((x) => x.name)
  const others = [conditional ? t("{0} conditional", [conditional]) : null, scheduled ? t("{0} scheduled", [scheduled]) : null].filter(Boolean)
  return (
    <>
      <DetailRow label={t("Automatic discount")} hint={t("Read only; details in the Discounts section")}>
        {automatic ? (
          <>
            <StatusDot tone="green">
              <span className="tabular-nums">
                −{range(info.automaticAtMinPrice, info.automaticAtMaxPrice, money)} ({range(percentOf(info.automaticAtMinPrice, info.minPrice), percentOf(info.automaticAtMaxPrice, info.maxPrice), percent)})
              </span>
            </StatusDot>
            <span className="block text-xs text-muted-foreground">{applied.join(", ")}</span>
          </>
        ) : (
          <span className="text-muted-foreground">{t("None")}</span>
        )}
        {others.length ? <span className="block text-xs text-muted-foreground">{others.join(" · ")}</span> : null}
      </DetailRow>
      {automatic ? (
        <DetailRow label={t("Price after discount")} hint={info.onSale ? t("On the special price") : undefined}>
          <span className="font-medium tabular-nums">{range(info.minPrice - info.automaticAtMinPrice, info.maxPrice - info.automaticAtMaxPrice, money)}</span>
        </DetailRow>
      ) : null}
    </>
  )
}

/** Every discount of a product, with what shoppers get now (product detail, admins only). */
export function ProductDiscountsSection({ productId }: { productId: number }) {
  const money = useMoney()
  const { enabled, query } = useProductDiscountInfo(productId)
  const [picking, setPicking] = useState(false)
  if (!enabled) return null

  const info = query.data
  const title = t("Discount")
  const actions = (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" onClick={() => setPicking(true)}>
        <ListPlusIcon aria-hidden /> {t("Pick discounts")}
      </Button>
      <Can permission="discounts.manage"><Button variant="outline" size="sm" render={<Link to="/cart-rules/new" />}>
        <PlusIcon aria-hidden /> {t("Create discount")}
      </Button></Can>
      <DiscountPickerDialog productId={productId} open={picking} onOpenChange={setPicking} />
    </div>
  )
  if (!info) {
    return (
      <DetailSection title={title} actions={actions}>
        <DetailBody>
          <p className="text-sm text-muted-foreground">{query.error ? t("Could not load the discounts.") : t("Loading…")}</p>
        </DetailBody>
      </DetailSection>
    )
  }

  const automatic = info.automaticAtMinPrice > 0 || info.automaticAtMaxPrice > 0
  const terms = (row: ProductDiscountRow) => termsText(row, money)
  const conditions = (row: ProductDiscountRow) =>
    [
      row.couponCode ? t("Needs code {0}", [row.couponCode]) : null,
      row.customerGroups.length ? t("Customer groups: {0}", [row.customerGroups.join(", ")]) : null,
      row.minOrderSubTotal ? t("Orders from {0}", [money(row.minOrderSubTotal)]) : null,
      row.maxDiscountedQuantity ? t("At most {0} units per order", [row.maxDiscountedQuantity]) : null,
      row.discountLimitation === 15
        ? t("Used {0}/{1} times", [row.usageCount, row.limitationTimes])
        : row.discountLimitation === 25
          ? t("{0} times per customer · used {1}", [row.limitationTimes, row.usageCount])
          : row.usageCount
            ? t("Used {0} times", [row.usageCount])
            : null,
      row.isCumulative ? t("Cumulative") : null,
    ].filter(Boolean)

  return (
    <DetailSection
      title={title}
      description={t("Product, category and brand discounts that apply to this product (all its variants).")}
      actions={actions}
    >
      <DetailList>
        <DetailRow label={t("Current selling price")} hint={info.onSale ? t("Special price applied") : info.variantCount ? t("Across {0} variants", [info.variantCount]) : undefined}>
          <span className="tabular-nums">{range(info.minPrice, info.maxPrice, money)}</span>
        </DetailRow>
        <DetailRow label={t("Automatic discount / 1 unit")} hint={t("What every shopper gets: no code, customer group or minimum order needed.")}>
          {automatic ? (
            <span className="tabular-nums">
              {range(info.automaticAtMinPrice, info.automaticAtMaxPrice, money)} ({range(percentOf(info.automaticAtMinPrice, info.minPrice), percentOf(info.automaticAtMaxPrice, info.maxPrice), percent)})
            </span>
          ) : (
            <span className="text-muted-foreground">{t("None")}</span>
          )}
        </DetailRow>
        <DetailRow label={t("Price after automatic discounts")}>
          {automatic ? <span className="font-medium tabular-nums">{range(info.minPrice - info.automaticAtMinPrice, info.maxPrice - info.automaticAtMaxPrice, money)}</span> : null}
        </DetailRow>
      </DetailList>
      {info.discounts.length ? (
        <div className="border-t">
          <Table aria-label={title}>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="pl-4">{t("Discount")}</TableHead>
                <TableHead>{t("Status")}</TableHead>
                <TableHead>{t("Discount value")}</TableHead>
                <TableHead className="text-right">{t("Off / 1 unit")}</TableHead>
                <TableHead>{t("Conditions")}</TableHead>
                <TableHead className="pr-4">{t("Time")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {info.discounts.map((row) => {
                const rowConditions = conditions(row)
                return (
                  <TableRow key={row.id}>
                    <TableCell className="pl-4 align-top whitespace-normal">
                      <Link className="inline-flex items-center gap-1 font-medium hover:underline" to={`/cart-rules/${row.id}`}>
                        {row.name} <ExternalLinkIcon className="size-3 text-muted-foreground" aria-hidden />
                      </Link>
                      <span className="block text-xs text-muted-foreground">{matchedLabel(row)}</span>
                    </TableCell>
                    <TableCell className="align-top">
                      <StatusDot tone={STATUS[row.status].tone}>{STATUS[row.status].label}</StatusDot>
                      {row.status === 0 ? (
                        <span className="block text-xs text-muted-foreground">
                          {row.isApplied ? t("Applied automatically") : row.isConditional ? t("Conditional") : t("A better discount applies")}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="align-top tabular-nums">{terms(row)}</TableCell>
                    <TableCell className="text-right align-top tabular-nums">
                      {range(row.amountAtMinPrice, row.amountAtMaxPrice, money)}
                      <span className="block text-xs text-muted-foreground">
                        {range(percentOf(row.amountAtMinPrice, info.minPrice), percentOf(row.amountAtMaxPrice, info.maxPrice), percent)}
                      </span>
                    </TableCell>
                    <TableCell className="align-top whitespace-normal">
                      {rowConditions.length ? (
                        <ul className="grid gap-0.5 text-xs">
                          {rowConditions.map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      ) : (
                        <span className="text-xs text-muted-foreground">{t("None")}</span>
                      )}
                    </TableCell>
                    <TableCell className="pr-4 align-top text-xs tabular-nums">
                      {row.startOn || row.endOn ? (
                        <>
                          <span className="block">{row.startOn ? formatDateTime(row.startOn) : t("Immediately")}</span>
                          <span className="block text-muted-foreground">→ {row.endOn ? formatDateTime(row.endOn) : t("No end")}</span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">{t("Unlimited")}</span>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      ) : (
        <DetailBody className="border-t">
          <p className="text-sm text-muted-foreground">{t("No discount targets this product, its categories or its brand.")}</p>
        </DetailBody>
      )}
    </DetailSection>
  )
}

/** List cell: the automatic discount every shopper gets now, the price after it and the other discounts. */
export function DiscountSummaryCell({ summary }: { summary: ProductDiscountSummary | undefined }) {
  const money = useMoney()
  if (!summary || (summary.activeCount === 0 && summary.scheduledCount === 0)) return <span className="text-muted-foreground">—</span>
  const automatic = summary.automaticAtMinPrice > 0 || summary.automaticAtMaxPrice > 0
  const others = [
    summary.conditionalCount ? t("{0} conditional", [summary.conditionalCount]) : null,
    summary.scheduledCount ? t("{0} scheduled", [summary.scheduledCount]) : null,
  ].filter(Boolean)
  return (
    <div className="grid gap-0.5" title={summary.activeNames.join("\n") || undefined}>
      {automatic ? (
        <StatusDot tone="green">
          <span className="tabular-nums">
            −{range(percentOf(summary.automaticAtMinPrice, summary.minPrice), percentOf(summary.automaticAtMaxPrice, summary.maxPrice), percent)} ·{" "}
            {range(summary.minPrice - summary.automaticAtMinPrice, summary.maxPrice - summary.automaticAtMaxPrice, money)}
          </span>
        </StatusDot>
      ) : summary.conditionalCount ? (
        <StatusDot tone="blue">{t("Conditional only")}</StatusDot>
      ) : (
        <StatusDot tone="amber">{t("Scheduled")}</StatusDot>
      )}
      {others.length && automatic ? <span className="text-xs text-muted-foreground">{others.join(" · ")}</span> : null}
    </div>
  )
}
