import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ListPlusIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { Link, useParams } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { RULE_TARGET, useAffiliateSettings, useAffiliateTiers, type AffiliateTier } from "@/lib/affiliates"
import { dialogBody, dialogHeaderBar } from "@/lib/dialog"
import { useMoney } from "@/lib/format"
import { locale, t } from "@/lib/i18n"
import { EmptyState, ErrorState, Field, PageHeader } from "@/components/common"
import { ConfirmAction } from "@/components/confirm"
import { DetailBody, DetailSection, SectionMenu } from "@/components/detail-section"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { NumberInput } from "@/components/number-input"
import { FlagDot } from "@/components/status"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupText } from "@/components/ui/input-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { TargetPickerDialog, type TargetOption } from "@/pages/discount-targets"
import { ProductPickerDialog } from "@/pages/products/linked-products"
import { flattenTree, type Category } from "@/pages/products/model"
import { Can } from "@/lib/session"

/*
  Sales > Affiliates > Tiers (levels reached with approved sales, each with its percent) and Commission rules
  (percents of categories, brands and products that beat the affiliate's own or tier rate).
*/

const rate = (value: number) => `${value.toLocaleString(locale, { maximumFractionDigits: 2 })}%`

/** Order of the percents, shown on both pages. */
function PrecedenceNote() {
  return (
    <Alert className="mb-6">
      <AlertDescription>
        {t("Each order line takes its rate in this order: product rule → nearest category → brand → the affiliate's own rate → tier rate → default rate. Rates are fixed when the order is placed.")}
      </AlertDescription>
    </Alert>
  )
}

/* ---------- Tiers ---------- */

export function AffiliateTierListPage() {
  const money = useMoney()
  const queryClient = useQueryClient()
  const tiers = useAffiliateTiers()
  const settings = useAffiliateSettings()
  const [deleting, setDeleting] = useState<AffiliateTier | null>(null)
  const period = settings.data?.tierPeriodDays ?? 0

  return (
    <>
      <PageHeader
        title={t("Affiliate tiers")}
        description={
          period > 0
            ? t("Affiliates move up or down tiers by their approved sales of the last {0} days.", [period])
            : t("Affiliates move up or down tiers by their total approved sales.")
        }
        actions={
          <Can permission="affiliates.manage"><Button render={<Link to="/affiliate-tiers/new" />} nativeButton={false}>
            <PlusIcon aria-hidden /> {t("Add tier")}
          </Button></Can>
        }
      />
      <PrecedenceNote />
      {tiers.error ? (
        <ErrorState error={tiers.error} />
      ) : !tiers.data ? (
        <Skeleton className="h-48" />
      ) : tiers.data.length === 0 ? (
        <EmptyState
          className="rounded-lg border"
          title={t("No tiers yet")}
          description={t("For example: Bronze 5% from the start, Silver 6% from 20 million, Gold 8% from 100 million of approved sales. Without tiers every affiliate uses the default rate.")}
          action={
            <Can permission="affiliates.manage"><Button render={<Link to="/affiliate-tiers/new" />} nativeButton={false}>
              <PlusIcon aria-hidden /> {t("Add tier")}
            </Button></Can>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <Table aria-label={t("Affiliate tiers")}>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="pl-4">{t("Tiers")}</TableHead>
                <TableHead className="text-right">{t("Minimum sales")}</TableHead>
                <TableHead className="text-right">{t("Commission rate")}</TableHead>
                <TableHead className="text-right">{t("Affiliates")}</TableHead>
                <TableHead className="w-12 pr-4">
                  <span className="sr-only">{t("Actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tiers.data.map((tier) => (
                <TableRow key={tier.id}>
                  <TableCell className="pl-4">
                    <span className="grid">
                      <Link className="font-medium hover:underline" to={`/affiliate-tiers/${tier.id}`}>
                        {tier.name}
                      </Link>
                      {tier.description ? <span className="max-w-96 truncate text-muted-foreground" title={tier.description}>{tier.description}</span> : null}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{tier.minSales > 0 ? money(tier.minSales) : t("From the start")}</TableCell>
                  <TableCell className="text-right tabular-nums">{rate(tier.rate)}</TableCell>
                  <TableCell className="text-right tabular-nums">{tier.affiliateCount.toLocaleString(locale)}</TableCell>
                  <TableCell className="pr-4">
                    <SectionMenu label={tier.name}>
                      <DropdownMenuItem render={<Link to={`/affiliate-tiers/${tier.id}`} />}>
                        <PencilIcon aria-hidden /> {t("Edit")}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem variant="destructive" onClick={() => setDeleting(tier)}>
                        <Trash2Icon aria-hidden /> {t("Delete")}
                      </DropdownMenuItem>
                    </SectionMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <ConfirmAction
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("Delete tier “{0}”?", [deleting?.name ?? ""])}
        description={t("Affiliates in this tier are placed again by their sales. Commissions of orders already placed do not change.")}
        confirmLabel={t("Delete")}
        onConfirm={async () => {
          await api(`/api/affiliate-tiers/${deleting?.id}`, { method: "DELETE" })
          toast.success(t("Tier deleted"))
          queryClient.invalidateQueries({ queryKey: ["affiliate-tiers"] })
          queryClient.invalidateQueries({ queryKey: ["affiliates"] })
        }}
      />
    </>
  )
}

type TierForm = { name: string; rate: number | null; minSales: number | null; description: string }

/** Route dialog /affiliate-tiers/new and /affiliate-tiers/:id. */
export function AffiliateTierPage() {
  const { id } = useParams()
  const isNew = id === "new"
  const tiers = useAffiliateTiers()
  const tier = isNew ? null : tiers.data?.find((x) => String(x.id) === id)
  if (!isNew && !tier) return <DialogLoading title={t("Affiliate tiers")} error={tiers.error ?? (tiers.data ? new Error(t("Tier not found.")) : null)} />
  return (
    <TierEditor
      key={id}
      id={isNew ? null : Number(id)}
      initial={tier ? { name: tier.name, rate: tier.rate, minSales: tier.minSales, description: tier.description ?? "" } : { name: "", rate: null, minSales: null, description: "" }}
    />
  )
}

function TierEditor({ id, initial }: { id: number | null; initial: TierForm }) {
  const { close } = useRouteDialog()
  const money = useMoney()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<TierForm>(initial)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof TierForm>(key: K, value: TierForm[K]) => setForm((f) => ({ ...f, [key]: value }))
  const save = useMutation({
    mutationFn: () => {
      const json = { ...form, rate: form.rate ?? 0, minSales: form.minSales ?? 0 }
      return id === null ? api("/api/affiliate-tiers", { method: "POST", json }) : api(`/api/affiliate-tiers/${id}`, { method: "PUT", json })
    },
    meta: { silent: true },
    onSuccess: () => {
      toast.success(t("Tier saved"))
      queryClient.invalidateQueries({ queryKey: ["affiliate-tiers"] })
      queryClient.invalidateQueries({ queryKey: ["affiliates"] })
      queryClient.invalidateQueries({ queryKey: ["affiliate"] })
      close()
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!form.name.trim()) return setError(t("Enter the tier name."))
    if (form.rate === null) return setError(t("Enter the commission rate."))
    setError(null)
    save.mutate()
  }

  return (
    <DialogForm title={id === null ? t("Add tier") : t("Edit tier “{0}”", [initial.name])} onSubmit={submit} submitting={save.isPending}>
      <div className="grid gap-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <Field label={t("Tier name")} htmlFor="tier-name" required>
          <Input id="tier-name" autoFocus maxLength={200} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder={t("Gold")} />
        </Field>
        <Field label={t("Commission rate (%)")} htmlFor="tier-rate" required hint={t("Replaces the default rate for affiliates in this tier (except those with their own rate).")}>
          <NumberInput id="tier-rate" decimals={2} min={0} max={100} value={form.rate} onValueChange={(value) => set("rate", value)} />
        </Field>
        <Field
          label={t("Minimum sales")}
          htmlFor="tier-min"
          hint={form.minSales ? t("Reaching {0} of approved sales moves an affiliate up to this tier.", [money(form.minSales)]) : t("0 = the starting tier of every affiliate.")}
        >
          <NumberInput id="tier-min" money min={0} value={form.minSales} onValueChange={(value) => set("minSales", value)} />
        </Field>
        <Field label={t("Benefits (shown to affiliates)")} htmlFor="tier-description">
          <Textarea id="tier-description" rows={3} maxLength={1000} value={form.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
      </div>
    </DialogForm>
  )
}

/* ---------- Commission rules ---------- */

type Rule = { id: number; targetType: number; targetId: number; name: string; isPublished: boolean; rate: number }
type Named = { id: number; name: string }

function invalidateRules(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["affiliate-commission-rules"] })
}

/** Asks the percent for new rules or an existing one. */
function RateDialog({
  open,
  title,
  description,
  initial,
  onClose,
  onSave,
}: {
  open: boolean
  title: string
  description?: string
  initial: number | null
  onClose: () => void
  onSave: (rate: number) => Promise<unknown>
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-md">
        {/* Mounted while open only, so every opening starts from `initial`. */}
        {open ? <RateForm title={title} description={description} initial={initial} onClose={onClose} onSave={onSave} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function RateForm({ title, description, initial, onClose, onSave }: { title: string; description?: string; initial: number | null; onClose: () => void; onSave: (rate: number) => Promise<unknown> }) {
  const [value, setValue] = useState<number | null>(initial)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (value === null) return setError(t("Enter the commission rate."))
    setBusy(true)
    try {
      await onSave(value)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} noValidate className="contents">
      <DialogHeader className={dialogHeaderBar}>
        <DialogTitle>{title}</DialogTitle>
        {description ? <DialogDescription>{description}</DialogDescription> : null}
      </DialogHeader>
      <div className={`${dialogBody} grid gap-4`}>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <Field label={t("Commission rate")} htmlFor="rule-rate" hint={t("0% = no commission on these products.")}>
          <InputGroup>
            <NumberInput id="rule-rate" inGroup autoFocus decimals={2} min={0} max={100} value={value} onValueChange={setValue} />
            <InputGroupAddon align="inline-end">
              <InputGroupText>%</InputGroupText>
            </InputGroupAddon>
          </InputGroup>
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("Cancel")}
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? t("Saving…") : t("Save")}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** The rules of one target type: a table and the picker to add targets. */
function RuleSection({
  type,
  title,
  description,
  pickLabel,
  emptyText,
  rules,
  options,
}: {
  type: 1 | 2 | 3
  title: string
  description: string
  pickLabel: string
  emptyText: string
  rules: Rule[]
  /** Categories / brands to pick from; products use the product search dialog. */
  options?: TargetOption[]
}) {
  const queryClient = useQueryClient()
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<Named[] | null>(null)
  const [editing, setEditing] = useState<Rule | null>(null)
  const [deleting, setDeleting] = useState<Rule | null>(null)
  const pick = (next: Named[]) => {
    setPicking(false)
    if (next.length) setPicked(next)
  }

  return (
    <DetailSection
      title={title}
      description={description}
      actions={
        <Button type="button" variant="outline" size="sm" onClick={() => setPicking(true)}>
          <ListPlusIcon aria-hidden /> {pickLabel}
        </Button>
      }
    >
      {rules.length ? (
        <Table aria-label={title}>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="pl-4">{RULE_TARGET[type]}</TableHead>
              <TableHead className="w-32">{t("Status")}</TableHead>
              <TableHead className="w-32 text-right">{t("Commission rate")}</TableHead>
              <TableHead className="w-12 pr-4">
                <span className="sr-only">{t("Actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rules.map((rule) => (
              <TableRow key={rule.id}>
                <TableCell className="pl-4 font-medium">
                  {type === 3 ? (
                    <Link className="hover:underline" to={`/products/${rule.targetId}`}>
                      {rule.name}
                    </Link>
                  ) : (
                    rule.name
                  )}
                </TableCell>
                <TableCell>
                  <FlagDot on={rule.isPublished} onLabel={t("Shown")} offLabel={t("Hidden")} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{rule.rate === 0 ? t("Excluded") : rate(rule.rate)}</TableCell>
                <TableCell className="pr-4">
                  <SectionMenu label={rule.name}>
                    <DropdownMenuItem onClick={() => setEditing(rule)}>
                      <PencilIcon aria-hidden /> {t("Change rate")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={() => setDeleting(rule)}>
                      <Trash2Icon aria-hidden /> {t("Delete rule")}
                    </DropdownMenuItem>
                  </SectionMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <DetailBody>
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        </DetailBody>
      )}

      {type === 3 ? (
        <ProductPickerDialog open={picking} onOpenChange={setPicking} title={pickLabel} description={description} value={[]} onConfirm={(next) => pick(next)} />
      ) : (
        <TargetPickerDialog open={picking} onOpenChange={setPicking} title={pickLabel} description={description} column={RULE_TARGET[type]} options={options ?? []} value={[]} onConfirm={pick} />
      )}
      <RateDialog
        open={picked !== null}
        title={t("Rate for {0} selected items", [picked?.length ?? 0])}
        description={picked?.map((x) => x.name).join(", ")}
        initial={null}
        onClose={() => setPicked(null)}
        onSave={async (value) => {
          await api("/api/affiliate-commission-rules", { method: "POST", json: { targetType: type, targetIds: picked?.map((x) => x.id) ?? [], rate: value } })
          toast.success(t("Commission rules saved"))
          invalidateRules(queryClient)
        }}
      />
      <RateDialog
        open={editing !== null}
        title={t("Rate for “{0}”", [editing?.name ?? ""])}
        initial={editing?.rate ?? null}
        onClose={() => setEditing(null)}
        onSave={async (value) => {
          await api(`/api/affiliate-commission-rules/${editing?.id}`, { method: "PUT", json: { rate: value } })
          toast.success(t("Commission rules saved"))
          invalidateRules(queryClient)
        }}
      />
      <ConfirmAction
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={t("Delete the rule of “{0}”?", [deleting?.name ?? ""])}
        description={t("Later orders use the next rate in the order. Orders already placed do not change.")}
        confirmLabel={t("Delete rule")}
        onConfirm={async () => {
          await api(`/api/affiliate-commission-rules/${deleting?.id}`, { method: "DELETE" })
          toast.success(t("Commission rule deleted"))
          invalidateRules(queryClient)
        }}
      />
    </DetailSection>
  )
}

export function AffiliateRuleListPage() {
  const rules = useQuery({ queryKey: ["affiliate-commission-rules"], queryFn: () => api<Rule[]>("/api/affiliate-commission-rules") })
  const categories = useQuery({ queryKey: ["categories"], queryFn: () => api<(Category & { isPublished: boolean })[]>("/api/categories") })
  const brands = useQuery({ queryKey: ["brands"], queryFn: () => api<TargetOption[]>("/api/brands") })
  const categoryOptions: TargetOption[] = flattenTree(categories.data ?? []).map(({ category, depth }) => ({
    id: category.id,
    name: category.name,
    isPublished: (category as Category & { isPublished: boolean }).isPublished,
    depth,
  }))
  const of = (type: number) => (rules.data ?? []).filter((x) => x.targetType === type)

  return (
    <>
      <PageHeader title={t("Commission rules")} description={t("Own rates for goods with different margins, for every affiliate.")} />
      <PrecedenceNote />
      {rules.error ? (
        <ErrorState error={rules.error} />
      ) : !rules.data ? (
        <Skeleton className="h-96" />
      ) : (
        <div className="grid gap-6">
          <RuleSection
            type={3}
            title={t("By product")}
            description={t("Applies to the product and all its variants; beats every other rule.")}
            pickLabel={t("Add product")}
            emptyText={t("No product has its own rate yet.")}
            rules={of(3)}
          />
          <RuleSection
            type={1}
            title={t("By category")}
            description={t("Also applies to subcategories; a product in several categories takes the nearest one (the higher rate when equally near).")}
            pickLabel={t("Add category")}
            emptyText={t("No category has its own rate yet.")}
            rules={of(1)}
            options={categoryOptions}
          />
          <RuleSection
            type={2}
            title={t("By brand")}
            description={t("Used when the product has no product or category rule.")}
            pickLabel={t("Add brands")}
            emptyText={t("No brand has its own rate yet.")}
            rules={of(2)}
            options={brands.data ?? []}
          />
        </div>
      )}
    </>
  )
}
