import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2Icon, RefreshCwIcon, SettingsIcon, WrenchIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { t, translateMessage } from "@/lib/i18n"
import { Can } from "@/lib/session"
import { DataTable } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, SwitchField } from "@/components/common"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { DetailSection } from "@/components/detail-section"
import { StatusDot, type StatusTone } from "@/components/status"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { qty } from "./shared"

type Issue = {
  kind: string
  warehouseId: number | null
  warehouseName: string | null
  productId: number | null
  productName: string | null
  sku: string | null
  orderId: number | null
  expected: number | null
  actual: number | null
  message: string
}

type LowStock = { warehouseId: number; warehouseName: string; productId: number; productName: string; sku: string | null; quantity: number; reserved: number; available: number; minQuantity: number }

type Monitor = { checkedOn: string; issues: Issue[]; lowStock: LowStock[] }

const KIND: Record<string, { label: string; tone: StatusTone; help: string }> = {
  ledger: { label: t("Ledger mismatch"), tone: "red", help: t("On hand differs from the sum of its ledger rows: something changed the data without going through the ledger.") },
  reserved: { label: t("Held stock mismatch"), tone: "red", help: t("The warehouse's held quantity differs from what orders hold.") },
  negative: { label: t("Negative stock"), tone: "red", help: t("Negative on hand, or more held than on hand.") },
  available: { label: t("Available quantity mismatch"), tone: "amber", help: t("The product's sellable quantity (shown in the store) differs from the warehouses; it is fixed every hour, or click “Fix available quantities”.") },
  "order-short": { label: t("Orders short of stock"), tone: "amber", help: t("Open orders without all their stock held (placed while short, or reopened after a cancellation): receive or transfer more stock.") },
  "stale-reservation": { label: t("Stale holds"), tone: "amber", help: t("Stock still held for canceled or delivered orders.") },
}

export function InventoryMonitorPage() {
  const queryClient = useQueryClient()
  const monitor = useQuery({ queryKey: ["inventory-monitor"], queryFn: () => api<Monitor>("/api/inventory/monitor") })
  const fix = useMutation({
    mutationFn: () => api<{ fixedCount: number }>("/api/inventory/monitor/fix-availability", { method: "POST" }),
    onSuccess: ({ fixedCount }) => {
      toast.success(t("Recalculated the available quantity of {0} products", [fixedCount]))
      queryClient.invalidateQueries({ queryKey: ["inventory-monitor"] })
    },
  })
  const m = monitor.data
  const byKind = Object.keys(KIND).map((kind) => ({ kind, rows: m?.issues.filter((i) => i.kind === kind) ?? [] }))
  const hasAvailability = (m?.issues ?? []).some((i) => i.kind === "available")

  return (
    <>
      <PageHeader
        title={t("Inventory monitor")}
        description={t("Reconciles stock with the ledger and the orders, and lists low stock. Checked every hour; a summary email goes out every morning when something is wrong.")}
        actions={
          <>
            <Button variant="outline" disabled={monitor.isFetching} onClick={() => monitor.refetch()}>
              <RefreshCwIcon aria-hidden /> {t("Check again")}
            </Button>
            <Can permission="inventory.approve">
              <Button variant="outline" render={<Link to="/inventory-monitor/settings" />} nativeButton={false}>
                <SettingsIcon aria-hidden /> {t("Settings")}
              </Button>
            </Can>
          </>
        }
      />
      {monitor.error ? (
        <ErrorState error={monitor.error} />
      ) : (
        <div className="grid gap-4">
          {m ? (
            m.issues.length ? (
              <Alert variant="destructive">
                <AlertTitle>{t("{0} problems found", [m.issues.length])}</AlertTitle>
                <AlertDescription>{t("Checked at {0}.", [formatDateTime(m.checkedOn)])}</AlertDescription>
              </Alert>
            ) : (
              <Alert>
                <CheckCircle2Icon aria-hidden />
                <AlertTitle>{t("Stock matches the ledger and the orders")}</AlertTitle>
                <AlertDescription>{t("Checked at {0}.", [formatDateTime(m.checkedOn)])}</AlertDescription>
              </Alert>
            )
          ) : null}
          {byKind
            .filter((g) => g.rows.length)
            .map((g) => (
              <DetailSection
                key={g.kind}
                title={
                  <span className="flex items-center gap-2">
                    <StatusDot tone={KIND[g.kind].tone}>{KIND[g.kind].label}</StatusDot>
                    <span className="text-muted-foreground">({g.rows.length})</span>
                  </span>
                }
                description={KIND[g.kind].help}
                actions={
                  g.kind === "available" && hasAvailability ? (
                    <Can permission="inventory.approve">
                      <Button size="sm" variant="outline" disabled={fix.isPending} onClick={() => fix.mutate()}>
                        <WrenchIcon aria-hidden /> {t("Fix available quantities")}
                      </Button>
                    </Can>
                  ) : undefined
                }
              >
                <div className="px-4 pb-2">
                  <DataTable
                    caption={KIND[g.kind].label}
                    rows={g.rows}
                    getRowKey={(i) => `${i.kind}-${i.warehouseId}-${i.productId}-${i.orderId}`}
                    empty={null}
                    columns={[
                      {
                        key: "what",
                        header: t("Item"),
                        cell: (i) => (
                          <span className="grid">
                            {i.productId ? (
                              i.warehouseId ? (
                                <Link to={`/inventory/card/${i.warehouseId}/${i.productId}`} className="font-medium hover:underline">
                                  {i.productName}
                                </Link>
                              ) : (
                                <Link to={`/products/${i.productId}`} className="font-medium hover:underline">
                                  {i.productName}
                                </Link>
                              )
                            ) : null}
                            <span className="text-xs text-muted-foreground">{[i.sku, i.warehouseName].filter(Boolean).join(" · ")}</span>
                            {i.orderId ? (
                              <Link to={`/orders/${i.orderId}`} className="text-xs hover:underline">
                                {t("Order #{0}", [i.orderId])}
                              </Link>
                            ) : null}
                          </span>
                        ),
                      },
                      { key: "expected", header: t("Expected"), className: "text-right tabular-nums", cell: (i) => qty(i.expected) },
                      { key: "actual", header: t("Actual"), className: "text-right tabular-nums", cell: (i) => qty(i.actual) },
                      { key: "message", header: t("Details"), className: "text-muted-foreground", cell: (i) => translateMessage(i.message) },
                    ]}
                  />
                </div>
              </DetailSection>
            ))}
          <DetailSection
            title={t("Low stock ({0})", [m?.lowStock.length ?? 0])}
            description={t("Available (on hand minus held) at or below the warehouse's reorder level. Set the reorder level on the product's stock card.")}
            actions={
              <Can permission="inventory.manage">
                <Button size="sm" variant="outline" render={<Link to="/stock-receipts/new" />} nativeButton={false}>
                  {t("New receipt")}
                </Button>
              </Can>
            }
          >
            <div className="px-4 pb-2">
              <DataTable
                caption={t("Low stock")}
                rows={m?.lowStock}
                isLoading={monitor.isLoading}
                getRowKey={(i) => `${i.warehouseId}-${i.productId}`}
                empty={<EmptyState title={t("No products below their reorder level")} />}
                columns={[
                  {
                    key: "product",
                    header: t("Products"),
                    sortValue: (i) => i.productName,
                    cell: (i) => (
                      <span className="grid">
                        <Link to={`/inventory/card/${i.warehouseId}/${i.productId}`} className="font-medium hover:underline">
                          {i.productName}
                        </Link>
                        {i.sku ? <span className="text-xs text-muted-foreground">{i.sku}</span> : null}
                      </span>
                    ),
                  },
                  { key: "warehouse", header: t("Inventory"), sortValue: (i) => i.warehouseName, cell: (i) => i.warehouseName },
                  { key: "qty", header: t("On hand"), className: "text-right tabular-nums", sortValue: (i) => i.quantity, cell: (i) => qty(i.quantity) },
                  { key: "reserved", header: t("Held"), className: "text-right tabular-nums", sortValue: (i) => i.reserved, cell: (i) => qty(i.reserved) },
                  {
                    key: "available",
                    header: t("Available"),
                    className: "text-right tabular-nums",
                    sortValue: (i) => i.available,
                    cell: (i) => <span className={i.available <= 0 ? "font-medium text-destructive" : "font-medium"}>{qty(i.available)}</span>,
                  },
                  { key: "min", header: t("Reorder level"), className: "text-right tabular-nums", sortValue: (i) => i.minQuantity, cell: (i) => qty(i.minQuantity) },
                ]}
              />
            </div>
          </DetailSection>
        </div>
      )}
    </>
  )
}

/* ---------------------------------------------------------------- Settings */

type Settings = { requireSeparateApprover: boolean; alertEmail: string | null }

export function InventorySettingsPage() {
  const query = useQuery({ queryKey: ["inventory-settings"], queryFn: () => api<Settings>("/api/inventory/settings") })
  if (!query.data) return <DialogLoading title={t("Inventory settings")} error={query.error} />
  return <SettingsForm settings={query.data} />
}

function SettingsForm({ settings }: { settings: Settings }) {
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const [form, setForm] = useState({ requireSeparateApprover: settings.requireSeparateApprover, alertEmail: settings.alertEmail ?? "" })
  const save = useMutation({
    mutationFn: () => api("/api/inventory/settings", { method: "PUT", json: form }),
    onSuccess: () => {
      toast.success(t("Inventory settings saved"))
      queryClient.invalidateQueries({ queryKey: ["inventory-settings"] })
      close()
    },
  })
  return (
    <DialogForm
      title={t("Inventory settings")}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
    >
      <Section title={t("Controls")}>
        <SwitchField
          id="inv-separate"
          label={t("Approver must differ from creator")}
          description={t("Receipts, issues, transfers and stock counts must be approved by someone other than their creator.")}
          checked={form.requireSeparateApprover}
          onCheckedChange={(on) => setForm({ ...form, requireSeparateApprover: on })}
        />
        <Field label={t("Alert email")} htmlFor="inv-email" hint={t("Every morning (from 7:00) a summary of stock problems and low stock is sent here. Leave empty to turn it off.")}>
          <Input id="inv-email" type="email" maxLength={450} value={form.alertEmail} onChange={(e) => setForm({ ...form, alertEmail: e.target.value })} />
        </Field>
      </Section>
    </DialogForm>
  )
}
