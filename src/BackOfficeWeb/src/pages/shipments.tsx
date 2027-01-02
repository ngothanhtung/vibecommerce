import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangleIcon, ExternalLinkIcon, MapPinIcon, PrinterIcon, RefreshCwIcon, Settings2Icon, TruckIcon, XCircleIcon } from "lucide-react"
import { useEffect, useMemo, useState, type FormEvent } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { formatDate, formatDateTime, useMoney } from "@/lib/format"
import { DataTable, formatSort, parseSort } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, SelectInput, SwitchField } from "@/components/common"
import { FilterBar, SearchInput } from "@/components/data-filter"
import { useUrlFilters, type FilterDef } from "@/lib/filters"
import { StatusChip, StatusDot } from "@/components/status"
import { CARRIER_LABEL, SHIPMENT_STATUS } from "@/lib/labels"
import { MapView, PointPicker, type LatLng, type MapMarker } from "@/components/map-view"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Field as UiField, FieldContent, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { DialogForm, DialogLoading, DialogView, useRouteDialog } from "@/components/form-dialog"
import { NumberInput } from "@/components/number-input"
import { usePageSize } from "@/lib/ui-store"
import { Can } from "@/lib/session"
import { t, translateMessage } from "@/lib/i18n"

/* =====================================================================
 * Types (Shipments.BackOffice view models)
 * ===================================================================== */

type ShipmentRow = {
  id: number
  trackingNumber: string | null
  orderId: number
  warehouseName: string
  createdOn: string
  carrierId: string
  serviceName: string | null
  status: number
  carrierStatus: string | null
  statusReason: string | null
  shippingCost: number | null
  codAmount: number
  receiverName: string | null
  deliveredOn: string | null
  lastSyncError: string | null
  shipperId: number | null
  shipperName: string | null
  codTransferredOn: string | null
}

/** The store's own shippers (api/shipments/shippers), fewest open shipments first. */
export type ShipperOption = { id: number; name: string; phoneNumber: string | null; openShipments: number }

export function useShipperOptions(enabled = true) {
  return useQuery({ queryKey: ["shipment-shippers"], queryFn: () => api<ShipperOption[]>("/api/shipments/shippers"), enabled, staleTime: 30_000 })
}

export type CarrierOption = {
  id: string
  name: string
  isAvailable: boolean
  canQuote: boolean
  canBook: boolean
  canCancel: boolean
  canPrintLabel: boolean
  hasLiveLocation: boolean
  needsCoordinates: boolean
}

type TrackingEvent = { occurredOn: string; status: number; statusKey: string; carrierStatus: string | null; description: string | null; location: string | null; source: number }
type Courier = { name: string | null; phone: string | null; vehicle: string | null; photoUrl: string | null; location: LatLng | null; locatedOn: string | null }
type Tracking = {
  id: number
  carrierName: string
  serviceName: string | null
  trackingNumber: string | null
  trackingUrl: string | null
  status: number
  carrierStatus: string | null
  statusReason: string | null
  isFinal: boolean
  isLive: boolean
  createdOn: string
  expectedDeliveryOn: string | null
  pickedUpOn: string | null
  deliveredOn: string | null
  courier: Courier | null
  origin: LatLng | null
  destination: LatLng | null
  route: LatLng[]
  events: TrackingEvent[]
}

type ShipmentDetail = {
  id: number
  orderId: number
  warehouseName: string
  trackingNumber: string | null
  createdOn: string
  carrierId: string
  shippingCost: number | null
  codAmount: number
  codTransferredOn: string | null
  weight: number | null
  length: number | null
  width: number | null
  height: number | null
  note: string | null
  lastSyncedOn: string | null
  lastSyncError: string | null
  restockedOn: string | null
  shippingAddress: { addressLine1: string | null; addressLine2: string | null; contactName: string | null; districtName: string | null; stateOrProvinceName: string | null; phone: string | null }
  items: { id: number; productId: number; productName: string; productSku: string | null; quantity: number }[]
  tracking: Tracking
  carrier: CarrierOption | null
  canCancel: boolean
  canSetStatus: boolean
  shipperId: number | null
  shipperName: string | null
  shipperPhone: string | null
  canAssignShipper: boolean
}

const EVENT_SOURCE: Record<number, string> = { 1: t("Staff member"), 2: t("Carrier webhook"), 3: t("Sync"), 4: t("System"), 5: t("Shippers") }

const carrierName = (id: string, fallback?: string | null) => CARRIER_LABEL[id] ?? fallback ?? id

export function ShipmentStatusDot({ status }: { status: number }) {
  const s = SHIPMENT_STATUS[status] ?? { label: String(status), tone: "grey" as const }
  return <StatusDot tone={s.tone}>{s.label}</StatusDot>
}

/* =====================================================================
 * List
 * ===================================================================== */

function shipmentFilters(): FilterDef[] {
  return [
    {
      key: "status",
      field: "Status",
      label: t("Status"),
      type: "multi",
      numeric: true,
      options: Object.entries(SHIPMENT_STATUS).map(([value, s]) => ({ value, label: s.label })),
    },
    {
      key: "carrier",
      field: "Carrier",
      label: t("Carriers"),
      type: "multi",
      options: Object.entries(CARRIER_LABEL).map(([value, label]) => ({ value, label })),
    },
    {
      key: "shipper",
      field: "Shipper",
      label: t("Shippers"),
      type: "multi",
      numeric: true,
      load: async () => (await api<ShipperOption[]>("/api/shipments/shippers")).map((s) => ({ value: String(s.id), label: s.name })),
    },
    {
      key: "cod",
      field: "Cod",
      label: t("Cash to collect"),
      type: "multi",
      options: [{ value: "held", label: t("Delivered, cash not handed over") }],
    },
    { key: "created", field: "Created", label: t("Created"), type: "date" },
  ]
}

export function ShipmentListPage() {
  const money = useMoney()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const sort = parseSort(params.get("sort"), { predicate: "CreatedOn", reverse: true })
  const defs = useMemo(() => shipmentFilters(), [])
  const filters = useUrlFilters(defs)
  const search = { ...(q ? (/^\d+$/.test(q) ? { OrderId: q } : { TrackingNumber: q }) : {}), ...filters.search }
  const pageSize = usePageSize()
  const query = useQuery({
    queryKey: ["shipments", page, pageSize, sort, search],
    queryFn: () => fetchGrid<ShipmentRow>("/api/shipments/grid", { page, pageSize, search, sort }),
    placeholderData: keepPreviousData,
  })
  const update = (next: Record<string, string | number | undefined>) => {
    const merged = new URLSearchParams(params)
    for (const [key, value] of Object.entries(next)) {
      if (value === undefined || value === "" || (key === "page" && value === 1)) merged.delete(key)
      else merged.set(key, String(value))
    }
    setParams(merged)
  }
  const filtered = q !== "" || Object.keys(filters.values).length > 0

  return (
    <>
      <PageHeader
        title={t("Shipments")}
        description={t("Deliveries to customers: by your staff, GHN or Grab. Create shipments from the order detail.")}
        actions={
          <Can permission="settings.store.manage">
            <Button variant="outline" render={<Link to="/shipping" />}>
              <Settings2Icon aria-hidden /> {t("Carriers")}
            </Button>
          </Can>
        }
      />
      <div className="mb-4">
        <FilterBar defs={defs} filters={filters}>
          <SearchInput label={t("Find shipments")} placeholder={t("Order ID or tracking number…")} value={q} onChange={(value) => update({ q: value, page: 1 })} />
        </FilterBar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Shipments")}
          sort={sort}
          onSortChange={(next) => update({ sort: formatSort(next), page: 1 })}
          rows={query.data?.items}
          isLoading={query.isLoading}
          getRowKey={(r) => r.id}
          rowHref={(r) => `/shipments/${r.id}`}
          empty={<EmptyState title={filtered ? t("No matching shipments") : t("No shipments yet")} />}
          page={page}
          pageCount={query.data?.numberOfPages}
          total={query.data?.totalRecord}
          onPageChange={(p) => update({ page: p })}
          columns={[
            { key: "id", sortKey: "Id", header: t("Shipments"), cell: (r) => <Link className="font-medium text-primary hover:underline" to={`/shipments/${r.id}`}>#{r.id}</Link> },
            { key: "order", sortKey: "OrderId", header: t("Orders"), cell: (r) => <Link className="hover:underline" to={`/orders/${r.orderId}`}>#{r.orderId}</Link> },
            {
              key: "carrier",
              sortKey: "CarrierId",
              header: t("Carriers"),
              cell: (r) => (
                <span>
                  {carrierName(r.carrierId)}
                  {r.shipperName ? (
                    <span className="block text-xs text-muted-foreground">{r.shipperName}</span>
                  ) : r.serviceName ? (
                    <span className="block text-xs text-muted-foreground">{r.serviceName}</span>
                  ) : null}
                </span>
              ),
            },
            { key: "tracking", sortKey: "TrackingNumber", header: t("Tracking number"), cell: (r) => r.trackingNumber ?? <span className="text-muted-foreground">—</span> },
            {
              key: "status",
              sortKey: "Status",
              header: t("Status"),
              cell: (r) => (
                <span className="inline-flex items-center gap-1.5">
                  <ShipmentStatusDot status={r.status} />
                  {r.lastSyncError ? <AlertTriangleIcon className="size-3.5 text-amber-500" aria-label={t("Sync error: {0}", [translateMessage(r.lastSyncError)])} /> : null}
                </span>
              ),
            },
            { key: "receiver", header: t("Recipient"), cell: (r) => r.receiverName ?? "—" },
            { key: "cod", sortKey: "CodAmount", header: t("COD"), className: "text-right tabular-nums", cell: (r) =>
                r.codAmount ? (
                  <span className="grid justify-items-end">
                    {money(r.codAmount)}
                    {r.status === 50 ? (
                      <span className="text-xs text-muted-foreground">{r.codTransferredOn ? t("Handed over") : t("Not handed over")}</span>
                    ) : null}
                  </span>
                ) : (
                  "—"
                ) },
            { key: "fee", sortKey: "ShippingCost", header: t("Delivery fee"), className: "text-right tabular-nums", cell: (r) => money(r.shippingCost) },
            { key: "warehouse", sortKey: "Warehouse.Name", header: t("Inventory"), cell: (r) => r.warehouseName },
            { key: "created", sortKey: "CreatedOn", header: t("Created"), className: "text-right text-muted-foreground", cell: (r) => formatDateTime(r.createdOn) },
          ]}
        />
      )}
    </>
  )
}

/* =====================================================================
 * Detail (journey, map, courier, actions)
 * ===================================================================== */

export function ShipmentDetailPage() {
  const { id } = useParams()
  const money = useMoney()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ["shipments", id],
    queryFn: () => api<ShipmentDetail>(`/api/shipments/${id}`),
    // While a driver is on the way the map follows them.
    refetchInterval: (q) => (q.state.data?.tracking.isLive ? 30_000 : false),
  })
  const sync = useMutation({
    mutationFn: () => api(`/api/shipments/${id}/sync`, { method: "POST" }),
    onSuccess: () => {
      toast.success(t("Status updated from the carrier"))
      void queryClient.invalidateQueries({ queryKey: ["shipments"] })
    },
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["shipments", id] }),
  })
  const label = useMutation({
    mutationFn: () => api<{ url: string }>(`/api/shipments/${id}/label`),
    onSuccess: (r) => window.open(r.url, "_blank", "noopener,noreferrer"),
  })
  const codReceived = useMutation({
    mutationFn: (received: boolean) => api(`/api/shipments/${id}/cod-received`, { method: "PUT", json: { received } }),
    onSuccess: (_, received) => {
      toast.success(received ? t("Cash on delivery recorded as handed over to the store") : t("Cash on delivery record undone"))
      void queryClient.invalidateQueries({ queryKey: ["shipments"] })
      void queryClient.invalidateQueries({ queryKey: ["shippers"] })
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : String(error)),
  })

  const s = query.data
  const tr = s?.tracking
  const markers = useMemo<MapMarker[]>(() => {
    if (!tr) return []
    const list: MapMarker[] = []
    if (tr.origin) list.push({ point: tr.origin, tone: "origin", label: t("Sending warehouse") })
    if (tr.destination) list.push({ point: tr.destination, tone: "destination", label: t("Drop-off point") })
    if (tr.courier?.location && !tr.isFinal) list.push({ point: tr.courier.location, tone: "courier", label: tr.courier.name ?? t("Driver") })
    return list
  }, [tr])

  if (!s || !tr) return <DialogLoading title={t("Shipments")} error={query.error} />
  const a = s.shippingAddress
  const status = SHIPMENT_STATUS[tr.status] ?? { label: String(tr.status), tone: "grey" as const }
  const booked = !!s.carrier?.canBook && !!s.trackingNumber

  return (
    <DialogView
      title={
        <span className="inline-flex flex-wrap items-center gap-2">
          {t("Shipment #{0}", [s.id])}
          <StatusChip tone={status.tone}>{status.label}</StatusChip>
        </span>
      }
      description={t("Created {0}", [formatDateTime(s.createdOn)])}
      actions={
        <>
          <Button variant="outline" render={<Link to={`/orders/${s.orderId}`} />}>
            {t("Order #")}
            {s.orderId}
          </Button>
          {booked ? (
            <Can permission="shipments.manage">
              <Button variant="outline" disabled={sync.isPending} onClick={() => sync.mutate()}>
                <RefreshCwIcon aria-hidden className={sync.isPending ? "animate-spin" : undefined} /> {t("Update from carrier")}
              </Button>
            </Can>
          ) : null}
          {booked && s.carrier?.canPrintLabel && !tr.isFinal ? (
            <Button variant="outline" disabled={label.isPending} onClick={() => label.mutate()}>
              <PrinterIcon aria-hidden /> {t("Print label")}
            </Button>
          ) : null}
          {s.canSetStatus && !tr.isFinal ? (
            <Can permission="shipments.manage">
              <Button variant="outline" render={<Link to="status" />}>
                <TruckIcon aria-hidden /> {t("Update status")}
              </Button>
            </Can>
          ) : null}
          {s.canCancel ? (
            <Can permission="shipments.manage">
              <Button variant="outline" render={<Link to="cancel" />}>
                <XCircleIcon aria-hidden /> {t("Cancel shipment")}
              </Button>
            </Can>
          ) : null}
        </>
      }
    >
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid content-start gap-6">
          {s.lastSyncError && !tr.isFinal ? (
            <Alert variant="destructive">
              <AlertTriangleIcon />
              <AlertTitle>{t("Could not update from the carrier")}</AlertTitle>
              <AlertDescription>
                {translateMessage(s.lastSyncError)}
                {s.lastSyncedOn ? ` (${formatDateTime(s.lastSyncedOn)})` : null}
              </AlertDescription>
            </Alert>
          ) : null}
          <Section
            title={t("Map")}
            description={
              tr.isLive && tr.courier?.location
                ? t("The driver's position refreshes every 30 seconds.")
                : markers.length && !tr.origin
                  ? t("The shipping warehouse has no map pin: pin it under Inventory > Warehouses to see the starting point.")
                  : undefined
            }
            actions={
              markers.length ? (
                <Can permission="shipments.manage">
                  <Button variant="outline" size="sm" render={<Link to="destination" />}>
                    <MapPinIcon aria-hidden /> {tr.destination ? t("Edit drop-off point") : t("Pin drop-off point")}
                  </Button>
                </Can>
              ) : undefined
            }
          >
            {markers.length ? (
              <MapView markers={markers} route={tr.route} follow={tr.isLive ? tr.courier?.location : null} />
            ) : (
              <EmptyState
                title={t("Not on the map yet")}
                description={t("The delivery address was not found on the map and the shipping warehouse has no pin. Pin the drop-off point to see the shipment on the map.")}
                action={
                  <Can permission="shipments.manage">
                    <Button variant="outline" render={<Link to="destination" />}>
                      <MapPinIcon aria-hidden /> {t("Pin drop-off point")}
                    </Button>
                  </Can>
                }
              />
            )}
          </Section>
          <Section title={t("Journey")}>
            {tr.events.length ? (
              <ol className="grid gap-4">
                {tr.events.map((e, i) => {
                  const es = SHIPMENT_STATUS[e.status]
                  return (
                    <li key={`${e.occurredOn}-${i}`} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 text-sm">
                      <span className={`mt-1.5 size-2 rounded-[2px] ${i === 0 ? "bg-primary" : "bg-muted-foreground/40"}`} aria-hidden />
                      <div>
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-medium">{es?.label ?? e.statusKey}</span>
                          <span className="text-xs text-muted-foreground">
                            {formatDateTime(e.occurredOn)} · {EVENT_SOURCE[e.source] ?? ""}
                            {e.carrierStatus ? ` · ${e.carrierStatus}` : ""}
                          </span>
                        </div>
                        {e.description ? <p>{e.description}</p> : null}
                        {e.location ? <p className="text-xs text-muted-foreground">{e.location}</p> : null}
                      </div>
                    </li>
                  )
                })}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">{t("No updates yet.")}</p>
            )}
          </Section>
          <Section title={t("Products in the shipment")}>
            <ul className="divide-y">
              {s.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                  <span>
                    <Link to={`/products/${item.productId}`} className="font-medium hover:underline">
                      {item.productName}
                    </Link>
                    {item.productSku ? <span className="block text-xs text-muted-foreground">{item.productSku}</span> : null}
                  </span>
                  <span className="tabular-nums">× {item.quantity}</span>
                </li>
              ))}
            </ul>
          </Section>
        </div>
        <div className="grid content-start gap-6">
          <Section title={t("Shipping")}>
            <dl className="grid gap-1.5 text-sm">
              <Row label={t("Unit")}>{carrierName(s.carrierId, tr.carrierName)}</Row>
              {tr.serviceName ? <Row label={t("Service")}>{tr.serviceName}</Row> : null}
              <Row label={t("Tracking number")}>
                {s.trackingNumber ? (
                  tr.trackingUrl ? (
                    <a href={tr.trackingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                      {s.trackingNumber} <ExternalLinkIcon className="size-3.5" aria-hidden />
                    </a>
                  ) : (
                    s.trackingNumber
                  )
                ) : (
                  "—"
                )}
              </Row>
              {tr.carrierStatus ? <Row label={t("Carrier status")}>{tr.carrierStatus}</Row> : null}
              {tr.statusReason ? <Row label={t("Reason")}>{tr.statusReason}</Row> : null}
              <Row label={t("Ship from")}>{s.warehouseName}</Row>
              <Row label={t("Delivery fee")}>{money(s.shippingCost)}</Row>
              <Row label={t("COD amount")}>{s.codAmount ? money(s.codAmount) : "—"}</Row>
              {s.carrierId === "Manual" && s.codAmount > 0 && tr.status === 50 ? (
                <Row label={t("Cash to collect")}>
                  <span className="grid justify-items-start gap-1">
                    {s.codTransferredOn ? t("Handed over {0}", [formatDate(s.codTransferredOn)]) : <StatusDot tone="amber">{t("Not handed over to the store")}</StatusDot>}
                    <Can permission="shipments.manage">
                      <Button variant="link" size="sm" className="h-auto p-0" disabled={codReceived.isPending} onClick={() => codReceived.mutate(!s.codTransferredOn)}>
                        {s.codTransferredOn ? t("Mark as not received") : t("Record as handed over")}
                      </Button>
                    </Can>
                  </span>
                </Row>
              ) : s.codTransferredOn ? (
                <Row label={t("COD paid out by carrier")}>{formatDate(s.codTransferredOn)}</Row>
              ) : null}
              {s.weight ? (
                <Row label={t("Parcel")}>
                  {t("{0} g", [s.weight.toLocaleString()])}
                  {s.length && s.width && s.height ? ` · ${s.length}×${s.width}×${s.height} cm` : ""}
                </Row>
              ) : null}
              {tr.expectedDeliveryOn && !tr.isFinal ? <Row label={t("Expected delivery")}>{formatDateTime(tr.expectedDeliveryOn)}</Row> : null}
              {tr.pickedUpOn ? <Row label={t("Picked up")}>{formatDateTime(tr.pickedUpOn)}</Row> : null}
              {tr.deliveredOn ? <Row label={t("Delivered")}>{formatDateTime(tr.deliveredOn)}</Row> : null}
              {s.restockedOn ? <Row label={t("Back in stock")}>{formatDateTime(s.restockedOn)}</Row> : null}
              {s.lastSyncedOn ? <Row label={s.carrierId === "Manual" ? t("Last update") : t("Update from carrier")}>{formatDateTime(s.lastSyncedOn)}</Row> : null}
            </dl>
            {s.note ? <p className="text-sm text-muted-foreground">{s.note}</p> : null}
          </Section>
          {s.carrierId === "Manual" ? (
            <Section
              title={t("Shippers")}
              description={s.shipperId ? t("The shipment shows in this person's shipper portal.") : t("Hand it to one of the store's shippers so they update the status from their phone.")}
              actions={
                s.canAssignShipper ? (
                  <Can permission="shipments.manage">
                    <Button variant="outline" size="sm" render={<Link to="shipper" />}>
                      {s.shipperId ? t("Change shipper") : t("Choose shipper")}
                    </Button>
                  </Can>
                ) : undefined
              }
            >
              {s.shipperId ? (
                <div className="grid text-sm">
                  <Link to={`/shippers/${s.shipperId}`} className="font-medium hover:underline">
                    {s.shipperName}
                  </Link>
                  {s.shipperPhone ? <a href={`tel:${s.shipperPhone}`} className="text-primary hover:underline">{s.shipperPhone}</a> : null}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{t("Not assigned yet.")}</p>
              )}
            </Section>
          ) : null}
          {tr.courier && (tr.courier.name || tr.courier.phone) && !(s.carrierId === "Manual" && s.shipperId) ? (
            <Section title={t("Driver")}>
              <div className="flex items-center gap-3 text-sm">
                {tr.courier.photoUrl ? <img src={tr.courier.photoUrl} alt="" className="size-10 rounded-full object-cover" /> : null}
                <div className="grid">
                  <span className="font-medium">{tr.courier.name ?? "—"}</span>
                  {tr.courier.phone ? <a href={`tel:${tr.courier.phone}`} className="text-primary hover:underline">{tr.courier.phone}</a> : null}
                  {tr.courier.vehicle ? <span className="text-muted-foreground">{tr.courier.vehicle}</span> : null}
                  {tr.courier.locatedOn ? <span className="text-xs text-muted-foreground">{t("Position at {0}", [formatDateTime(tr.courier.locatedOn)])}</span> : null}
                </div>
              </div>
            </Section>
          ) : null}
          <Section title={t("Ship to")}>
            <div className="grid gap-0.5 text-sm">
              <span className="font-medium">{a?.contactName ?? "—"}</span>
              {a?.phone ? <span>{a.phone}</span> : null}
              <span className="text-muted-foreground">{[a?.addressLine1, a?.addressLine2, a?.districtName, a?.stateOrProvinceName].filter(Boolean).join(", ")}</span>
            </div>
          </Section>
        </div>
      </div>
    </DialogView>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  )
}

/** Nested dialog: cancel the shipment (at the carrier first); its units go back into stock. */
export function ShipmentCancelPage() {
  const { id } = useParams()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const [reason, setReason] = useState("")
  const cancel = useMutation({
    mutationFn: () => api(`/api/shipments/${id}/cancel`, { method: "POST", json: { reason } }),
    onSuccess: () => {
      toast.success(t("Shipment cancelled, goods back in stock"))
      void queryClient.invalidateQueries({ queryKey: ["shipments"] })
      void queryClient.invalidateQueries({ queryKey: ["order"] })
      void queryClient.invalidateQueries({ queryKey: ["stocks"] })
      close()
    },
  })
  return (
    <DialogForm
      title={t("Cancel shipment #{0}", [id])}
      description={t("Shipments booked with GHN / Grab are cancelled at the carrier first. The goods go back into stock and stay held for the order.")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        cancel.mutate()
      }}
      submitting={cancel.isPending}
      submitLabel={t("Cancel shipment")}
      submitDisabled={!reason.trim()}
    >
      <Section title={t("Reason")}>
        <Field label={t("Reason for canceling")} htmlFor="reason" required>
          <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("E.g. customer changed address, resending with another carrier…")} />
        </Field>
      </Section>
    </DialogForm>
  )
}

/** Nested dialog: hands a manual shipment to one of the store's shippers (their portal lists it) or takes it back. */
export function ShipmentShipperPage() {
  const { id } = useParams()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ["shipments", id], queryFn: () => api<ShipmentDetail>(`/api/shipments/${id}`) })
  const shippers = useShipperOptions()
  const [shipperId, setShipperId] = useState<string | undefined>(undefined)
  const save = useMutation({
    mutationFn: (value: number | null) => api(`/api/shipments/${id}/shipper`, { method: "PUT", json: { shipperId: value } }),
    onSuccess: (_, value) => {
      toast.success(value ? t("Shipment assigned to the shipper") : t("Shipper removed from the shipment"))
      void queryClient.invalidateQueries({ queryKey: ["shipments"] })
      void queryClient.invalidateQueries({ queryKey: ["shipment-shippers"] })
      void queryClient.invalidateQueries({ queryKey: ["shippers"] })
      close()
    },
  })
  const s = query.data
  if (!s) return <DialogLoading title={t("Shippers")} error={query.error} />
  const value = shipperId ?? (s.shipperId ? String(s.shipperId) : "")
  return (
    <DialogForm
      title={t("Shipper of shipment #{0}", [s.id])}
      description={t("The chosen person sees the shipment in the shipper portal and reports pickup and delivery from their phone.")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate(value ? Number(value) : null)
      }}
      submitting={save.isPending}
      submitLabel={t("Save")}
    >
      <Section title={t("Shippers")}>
        <Field label={t("Assign to")} htmlFor="shipper" hint={shippers.data && !shippers.data.length ? t("No shippers yet: add them under Shipments > Shippers.") : undefined}>
          <SelectInput
            id="shipper"
            className="w-full"
            value={value}
            onValueChange={setShipperId}
            placeholder={shippers.isLoading ? t("Loading…") : undefined}
            clearLabel={t("Nobody")}
            options={(shippers.data ?? []).map((o) => ({
              value: String(o.id),
              label: o.openShipments ? t("{0} ({1} in progress)", [o.name, o.openShipments]) : o.name,
            }))}
          />
        </Field>
      </Section>
    </DialogForm>
  )
}

/** Nested dialog: pins the drop-off point of a shipment (search the address, click or drag the pin). */
export function ShipmentDestinationPage() {
  const { id } = useParams()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ["shipments", id], queryFn: () => api<ShipmentDetail>(`/api/shipments/${id}`) })
  const [point, setPoint] = useState<LatLng | null | undefined>(undefined)
  const save = useMutation({
    mutationFn: (value: LatLng | null) => api(`/api/shipments/${id}/destination`, { method: "PUT", json: value ?? {} }),
    onSuccess: () => {
      toast.success(t("Drop-off point saved"))
      void queryClient.invalidateQueries({ queryKey: ["shipments"] })
      close()
    },
  })
  const s = query.data
  if (!s) return <DialogLoading title={t("Drop-off point on the map")} error={query.error} />
  const a = s.shippingAddress
  const address = [a?.addressLine1, a?.districtName, a?.stateOrProvinceName].filter(Boolean).join(", ")
  const value = point === undefined ? s.tracking.destination : point
  return (
    <DialogForm
      title={t("Drop-off point on the map")}
      description={address || undefined}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate(value)
      }}
      submitting={save.isPending}
      submitLabel={t("Save drop-off point")}
    >
      <Section title={t("Drop-off point")} description={t("Search the address, click the map or drag the pin to the customer's door.")}>
        <PointPicker value={value} onChange={setPoint} query={address} />
      </Section>
    </DialogForm>
  )
}

/** Nested dialog: status / courier / link of a manual shipment (staff delivery, a Grab booked in the app…). */
export function ShipmentManualStatusPage() {
  const { id } = useParams()
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ["shipments", id], queryFn: () => api<ShipmentDetail>(`/api/shipments/${id}`) })
  const [form, setForm] = useState({ status: "", note: "", trackingNumber: "", trackingUrl: "", serviceName: "", courierName: "", courierPhone: "", courierVehicle: "", shippingCost: null as number | null })
  useEffect(() => {
    const s = query.data
    if (!s) return
    setForm({
      status: String(s.tracking.status),
      note: "",
      trackingNumber: s.trackingNumber ?? "",
      trackingUrl: s.tracking.trackingUrl ?? "",
      serviceName: s.tracking.serviceName ?? "",
      courierName: s.tracking.courier?.name ?? "",
      courierPhone: s.tracking.courier?.phone ?? "",
      courierVehicle: s.tracking.courier?.vehicle ?? "",
      shippingCost: s.shippingCost,
    })
  }, [query.data])
  const save = useMutation({
    mutationFn: () => api(`/api/shipments/${id}/status`, { method: "POST", json: { ...form, status: Number(form.status) } }),
    onSuccess: () => {
      toast.success(t("Shipment updated"))
      void queryClient.invalidateQueries({ queryKey: ["shipments"] })
      void queryClient.invalidateQueries({ queryKey: ["order"] })
      void queryClient.invalidateQueries({ queryKey: ["orders"] })
      close()
    },
  })
  if (!query.data) return <DialogLoading title={t("Update status")} error={query.error} />
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  return (
    <DialogForm
      title={t("Update shipment #{0}", [id])}
      description={t("Own delivery or a driver booked elsewhere: record the status so the customer can follow. Cancelled / returned goods go back into stock automatically.")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
    >
      <div className="grid gap-6">
        <Section title={t("Status")}>
          <Field label={t("Status")} htmlFor="status">
            <SelectInput
              id="status"
              className="w-full"
              value={form.status}
              onValueChange={(status) => set({ status })}
              options={Object.entries(SHIPMENT_STATUS).map(([value, s]) => ({ value, label: s.label }))}
            />
          </Field>
          <Field label={t("Note for the customer")} htmlFor="note" hint={t("Shown in the customer's delivery journey.")}>
            <Textarea id="note" value={form.note} onChange={(e) => set({ note: e.target.value })} />
          </Field>
        </Section>
        <Section title={t("Driver and tracking number")}>
          <Field label={t("Service")} htmlFor="svc">
            <Input id="svc" value={form.serviceName} onChange={(e) => set({ serviceName: e.target.value })} placeholder={t("E.g. Grab (booked in the app), shop staff")} />
          </Field>
          <Field label={t("Tracking number")} htmlFor="tn">
            <Input id="tn" value={form.trackingNumber} onChange={(e) => set({ trackingNumber: e.target.value })} />
          </Field>
          <Field label={t("Tracking link")} htmlFor="url" hint={t("Trip sharing link of Grab / the carrier, opened by the customer.")}>
            <Input id="url" type="url" value={form.trackingUrl} onChange={(e) => set({ trackingUrl: e.target.value })} placeholder="https://" />
          </Field>
          <Field label={t("Driver name")} htmlFor="cn">
            <Input id="cn" value={form.courierName} onChange={(e) => set({ courierName: e.target.value })} />
          </Field>
          <Field label={t("Driver phone")} htmlFor="cp">
            <Input id="cp" value={form.courierPhone} onChange={(e) => set({ courierPhone: e.target.value })} />
          </Field>
          <Field label={t("Vehicle")} htmlFor="cv">
            <Input id="cv" value={form.courierVehicle} onChange={(e) => set({ courierVehicle: e.target.value })} placeholder={t("E.g. Honda Wave 59X1-123.45")} />
          </Field>
          <Field label={t("Delivery fee")} htmlFor="cost">
            <NumberInput id="cost" money value={form.shippingCost} onValueChange={(shippingCost) => set({ shippingCost })} />
          </Field>
        </Section>
      </div>
    </DialogForm>
  )
}

/* =====================================================================
 * Create (from the order detail)
 * ===================================================================== */

type ItemToShip = { productId: number; productName: string; productSku: string | null; orderItemId: number; orderedQuantity: number; shippedQuantity: number; availableQuantity: number; isStockTracked: boolean; quantityToShip: number }
type Draft = {
  items: ItemToShip[]
  weight: number | null
  length: number | null
  width: number | null
  height: number | null
  codAmount: number
  originAddress: string | null
  originLatitude: number | null
  originLongitude: number | null
  receiverName: string | null
  receiverPhone: string | null
  destinationAddress: string | null
  paymentMethod: string | null
  orderTotal: number
  paidAmount: number
  codOnOtherShipments: number
  carriers: CarrierOption[]
}
type Quote = { serviceCode: string; serviceName: string; fee: number; expectedDeliveryOn: string | null; distance: number | null }
type CarrierQuotes = { carrierId: string; carrierName: string; quotes: Quote[]; error: string | null }

export function ShipmentCreatePage() {
  const { id: orderId } = useParams()
  const { close } = useRouteDialog()
  const money = useMoney()
  const queryClient = useQueryClient()
  const warehouses = useQuery({ queryKey: ["warehouses"], queryFn: () => api<{ id: number; name: string; isActive: boolean }[]>("/api/warehouses") })
  // The warehouse holding the order's stock comes first (stock is held there when the order is placed).
  const orderStock = useQuery({
    queryKey: ["order-stock", orderId],
    queryFn: () => api<{ lines: { warehouseId: number | null; reserved: number }[] }>(`/api/orders/${orderId}/stock`),
    retry: false,
  })
  const [warehouseId, setWarehouseId] = useState("")
  const [carrierId, setCarrierId] = useState("Manual")
  const [items, setItems] = useState<ItemToShip[]>([])
  const [parcel, setParcel] = useState<{ weight: number | null; length: number | null; width: number | null; height: number | null }>({ weight: null, length: null, width: null, height: null })
  const [cod, setCod] = useState<number | null>(0)
  const [note, setNote] = useState("")
  const [manual, setManual] = useState({ trackingNumber: "", trackingUrl: "", serviceName: "", courierName: "", courierPhone: "", shippingCost: null as number | null })
  const [shipperId, setShipperId] = useState("")
  const [destination, setDestination] = useState<LatLng | null>(null)
  const [quotes, setQuotes] = useState<CarrierQuotes[] | null>(null)
  const [serviceCode, setServiceCode] = useState("")
  const [quoting, setQuoting] = useState(false)

  useEffect(() => {
    if (warehouseId || !warehouses.data?.length || orderStock.isPending) return
    const held = orderStock.data?.lines.find((l) => l.warehouseId && l.reserved > 0)?.warehouseId
    setWarehouseId(String(held ?? warehouses.data.find((w) => w.isActive)?.id ?? warehouses.data[0].id))
  }, [warehouses.data, warehouseId, orderStock.data, orderStock.isPending])
  const draft = useQuery({
    queryKey: ["items-to-ship", orderId, warehouseId],
    queryFn: () => api<Draft>(`/api/orders/${orderId}/items-to-ship?warehouseId=${warehouseId}`),
    enabled: !!warehouseId,
  })
  useEffect(() => {
    const d = draft.data
    if (!d) return
    setItems(d.items.map((i) => ({ ...i, quantityToShip: Math.max(0, Math.min(i.quantityToShip, i.availableQuantity)) })))
    setParcel({ weight: d.weight, length: d.length, width: d.width, height: d.height })
    setCod(d.codAmount)
    setQuotes(null)
  }, [draft.data])

  const carriers = draft.data?.carriers ?? []
  const carrier = carriers.find((c) => c.id === carrierId)
  const booking = !!carrier?.canBook
  const shippers = useShipperOptions(!booking)
  const total = items.reduce((sum, i) => sum + (i.quantityToShip || 0), 0)
  const lines = items.filter((i) => i.quantityToShip > 0)
  const carrierQuotes = quotes?.find((q) => q.carrierId === carrierId)

  const getQuotes = async () => {
    setQuoting(true)
    try {
      const p = new URLSearchParams({ warehouseId, items: lines.map((i) => `${i.orderItemId}:${i.quantityToShip}`).join(","), carrierId })
      for (const [key, value] of Object.entries({ ...parcel, cod })) if (value !== null && value !== undefined) p.set(key, String(value))
      if (destination) {
        p.set("lat", String(destination.latitude))
        p.set("lng", String(destination.longitude))
      }
      const found = await api<CarrierQuotes[]>(`/api/orders/${orderId}/shipping-quotes?${p}`)
      setQuotes(found)
      const mine = found.find((q) => q.carrierId === carrierId)
      const cheapest = mine?.quotes.slice().sort((a, b) => a.fee - b.fee)[0]
      setServiceCode(cheapest?.serviceCode ?? "")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("Could not get prices."))
    } finally {
      setQuoting(false)
    }
  }

  const create = useMutation({
    mutationFn: () =>
      api<{ id: number }>("/api/shipments", {
        method: "POST",
        json: {
          orderId: Number(orderId),
          warehouseId: Number(warehouseId),
          carrierId,
          serviceCode: booking ? serviceCode || null : null,
          ...(booking
            ? {}
            : {
                ...manual,
                trackingNumber: manual.trackingNumber || null,
                // A shipper of the store: courier name and phone come from their account.
                shipperId: shipperId ? Number(shipperId) : null,
                courierName: shipperId ? null : manual.courierName,
                courierPhone: shipperId ? null : manual.courierPhone,
              }),
          ...parcel,
          codAmount: cod ?? 0,
          note: note || null,
          destinationLatitude: destination?.latitude ?? null,
          destinationLongitude: destination?.longitude ?? null,
          items: lines,
        },
      }),
    onSuccess: () => {
      toast.success(booking ? t("Booked with {0}", [carrier?.name ?? carrierId]) : t("Shipment created"))
      void queryClient.invalidateQueries({ queryKey: ["order", orderId] })
      void queryClient.invalidateQueries({ queryKey: ["shipments"] })
      void queryClient.invalidateQueries({ queryKey: ["order-stock", orderId] })
      void queryClient.invalidateQueries({ queryKey: ["stocks"] })
      close()
    },
  })

  const d = draft.data
  return (
    <DialogForm
      title={t("Create shipment for order #{0}", [orderId])}
      description={t("Pick the warehouse, the carrier and the quantities of this delivery; stock is deducted when the shipment is created. An order can ship in several parts.")}
      onSubmit={(e) => {
        e.preventDefault()
        if (total) create.mutate()
      }}
      submitting={create.isPending}
      submitLabel={booking ? t("Book delivery") : t("Create shipment")}
      submitDisabled={!total || (booking && carrier?.needsCoordinates && !destination && !carrierQuotes?.quotes.length)}
    >
      <div className="grid gap-6">
        <Section title={t("Ship-from warehouse")}>
          <Field label={t("Ship-from warehouse")} htmlFor="wh" hint={d?.originAddress ?? undefined}>
            <SelectInput
              id="wh"
              className="w-full"
              value={warehouseId}
              onValueChange={setWarehouseId}
              options={(warehouses.data ?? []).filter((w) => w.isActive || String(w.id) === warehouseId).map((w) => ({ value: w.id, label: w.name }))}
            />
          </Field>
        </Section>
        {draft.error ? <ErrorState error={draft.error} /> : null}
        <DataTable
          caption={t("Products to ship")}
          rows={items}
          isLoading={draft.isLoading}
          getRowKey={(i) => i.orderItemId}
          empty={<EmptyState title={t("Nothing left to ship from this warehouse")} />}
          columns={[
            { key: "name", header: t("Products"), cell: (i) => <span className="font-medium">{i.productName}</span> },
            { key: "ordered", header: t("Ordered"), className: "text-right", cell: (i) => i.orderedQuantity },
            { key: "shipped", header: t("Shipped"), className: "text-right", cell: (i) => i.shippedQuantity },
            {
              key: "available",
              header: t("Available in this warehouse"),
              className: "text-right tabular-nums",
              cell: (i) => (i.isStockTracked ? i.availableQuantity : <span className="text-muted-foreground">{t("Not tracked")}</span>),
            },
            {
              key: "qty",
              header: t("Ship now"),
              cell: (i) => (
                <NumberInput
                  className="w-24"
                  decimals={0}
                  min={0}
                  max={Math.min(i.orderedQuantity - i.shippedQuantity, i.availableQuantity)}
                  aria-label={t("Quantity to ship of {0}", [i.productName])}
                  value={i.quantityToShip}
                  onValueChange={(v) => {
                    setItems(items.map((x) => (x.orderItemId === i.orderItemId ? { ...x, quantityToShip: Math.max(0, v ?? 0) } : x)))
                    setQuotes(null)
                  }}
                />
              ),
            },
          ]}
        />
        <Section title={t("Carrier")} description={d ? t("Receiver: {0}", [[d.receiverName, d.receiverPhone, d.destinationAddress].filter(Boolean).join(" · ")]) : undefined}>
          <RadioGroup
            value={carrierId}
            onValueChange={(value) => {
              setCarrierId(String(value))
              setServiceCode("")
            }}
            className="grid gap-3 sm:grid-cols-3"
          >
            {carriers.map((c) => (
              <FieldLabel key={c.id} htmlFor={`carrier-${c.id}`}>
                <UiField orientation="horizontal" data-disabled={!c.isAvailable ? "true" : undefined}>
                  <FieldContent>
                    <FieldTitle>{carrierName(c.id, c.name)}</FieldTitle>
                    <FieldDescription>
                      {!c.isAvailable
                        ? t("Not enabled or not configured")
                        : c.id === "Manual"
                          ? t("Your staff or a driver booked elsewhere: update the status yourself")
                          : c.hasLiveLocation
                            ? t("Fast in-city delivery, driver on a map")
                            : t("Booking, labels, automatic statuses")}
                    </FieldDescription>
                  </FieldContent>
                  <RadioGroupItem value={c.id} id={`carrier-${c.id}`} disabled={!c.isAvailable} />
                </UiField>
              </FieldLabel>
            ))}
          </RadioGroup>
          {!booking ? (
            <>
              <Field label={t("Service")} htmlFor="svc">
                <Input id="svc" value={manual.serviceName} onChange={(e) => setManual({ ...manual, serviceName: e.target.value })} placeholder={t("E.g. Grab (booked in the app), shop staff")} />
              </Field>
              <Field label={t("Tracking number")} htmlFor="tracking">
                <Input id="tracking" value={manual.trackingNumber} onChange={(e) => setManual({ ...manual, trackingNumber: e.target.value })} placeholder={t("Optional")} />
              </Field>
              <Field label={t("Tracking link")} htmlFor="turl" hint={t("Trip sharing link of Grab / the carrier, opened by the customer.")}>
                <Input id="turl" type="url" value={manual.trackingUrl} onChange={(e) => setManual({ ...manual, trackingUrl: e.target.value })} placeholder="https://" />
              </Field>
              <Field
                label={t("Shippers")}
                htmlFor="shipper"
                hint={t("The store's shipper sees the shipment in the /shipper portal and updates its status. Leave empty for an outside driver.")}
              >
                <SelectInput
                  id="shipper"
                  className="w-full"
                  value={shipperId}
                  onValueChange={setShipperId}
                  clearLabel={t("Outside driver / none")}
                  options={(shippers.data ?? []).map((o) => ({
                    value: String(o.id),
                    label: o.openShipments ? t("{0} ({1} in progress)", [o.name, o.openShipments]) : o.name,
                  }))}
                />
              </Field>
              {shipperId ? null : (
                <>
                  <Field label={t("Driver name")} htmlFor="cname">
                    <Input id="cname" value={manual.courierName} onChange={(e) => setManual({ ...manual, courierName: e.target.value })} />
                  </Field>
                  <Field label={t("Driver phone")} htmlFor="cphone">
                    <Input id="cphone" value={manual.courierPhone} onChange={(e) => setManual({ ...manual, courierPhone: e.target.value })} />
                  </Field>
                </>
              )}
              <Field label={t("Delivery fee")} htmlFor="cost">
                <NumberInput id="cost" money value={manual.shippingCost} onValueChange={(shippingCost) => setManual({ ...manual, shippingCost })} />
              </Field>
            </>
          ) : null}
        </Section>
        <Section title={t("Parcel and cash on delivery")}>
          <Field label={t("Weight (grams)")} htmlFor="weight" hint={t("Estimated from the products' weights; products without a weight use the default.")}>
            <NumberInput id="weight" decimals={0} value={parcel.weight} onValueChange={(weight) => { setParcel({ ...parcel, weight }); setQuotes(null) }} />
          </Field>
          <Field label={t("Size (cm)")} htmlFor="length" hint={t("Length × width × height")}>
            <div className="flex items-center gap-2">
              <NumberInput id="length" className="w-24" decimals={0} aria-label={t("Length")} value={parcel.length} onValueChange={(length) => { setParcel({ ...parcel, length }); setQuotes(null) }} />
              ×
              <NumberInput className="w-24" decimals={0} aria-label={t("Width")} value={parcel.width} onValueChange={(width) => { setParcel({ ...parcel, width }); setQuotes(null) }} />
              ×
              <NumberInput className="w-24" decimals={0} aria-label={t("Height")} value={parcel.height} onValueChange={(height) => { setParcel({ ...parcel, height }); setQuotes(null) }} />
            </div>
          </Field>
          <Field
            label={t("COD amount")}
            htmlFor="cod"
            hint={
              d
                ? t("Order {0} · paid {1} · collected by other shipments {2}", [money(d.orderTotal), money(d.paidAmount), money(d.codOnOtherShipments)])
                : undefined
            }
          >
            <NumberInput id="cod" money value={cod} onValueChange={(v) => { setCod(v); setQuotes(null) }} />
          </Field>
          <Field label={t("Note for the driver")} htmlFor="note">
            <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("E.g. call before delivering, office hours only…")} />
          </Field>
        </Section>
        {booking && carrier?.needsCoordinates ? (
          <Section
            title={t("Drop-off point on the map")}
            description={
              d?.originLatitude == null
                ? t("This warehouse is not pinned: Grab needs its location (Inventory > Warehouses).")
                : t("Grab delivers to coordinates: check the pin and drag it to the customer's door. Without a pin the address is looked up.")
            }
          >
            <PointPicker
              value={destination}
              onChange={(v) => {
                setDestination(v)
                setQuotes(null)
              }}
              query={d?.destinationAddress ?? ""}
            />
          </Section>
        ) : null}
        {booking && carrier?.canQuote ? (
          <Section
            title={t("Prices and services")}
            actions={
              <Button type="button" variant="outline" size="sm" disabled={quoting || !total} onClick={() => void getQuotes()}>
                <RefreshCwIcon aria-hidden className={quoting ? "animate-spin" : undefined} /> {quotes ? t("Refresh prices") : t("Get prices")}
              </Button>
            }
          >
            {carrierQuotes?.error ? (
              <Alert variant="destructive">
                <AlertTriangleIcon />
                <AlertDescription>{translateMessage(carrierQuotes.error)}</AlertDescription>
              </Alert>
            ) : carrierQuotes?.quotes.length ? (
              <RadioGroup value={serviceCode} onValueChange={(v) => setServiceCode(String(v))} className="grid gap-2">
                {carrierQuotes.quotes.map((q) => (
                  <FieldLabel key={q.serviceCode} htmlFor={`svc-${q.serviceCode}`}>
                    <UiField orientation="horizontal">
                      <FieldContent>
                        <FieldTitle>
                          {q.serviceName} · {money(q.fee)}
                        </FieldTitle>
                        <FieldDescription>
                          {[
                            q.expectedDeliveryOn ? t("Expected delivery {0}", [formatDateTime(q.expectedDeliveryOn)]) : null,
                            q.distance ? t("{0} km", [(q.distance / 1000).toFixed(1)]) : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || " "}
                        </FieldDescription>
                      </FieldContent>
                      <RadioGroupItem value={q.serviceCode} id={`svc-${q.serviceCode}`} />
                    </UiField>
                  </FieldLabel>
                ))}
              </RadioGroup>
            ) : (
              <p className="text-sm text-muted-foreground">{t("Click “Get prices” to see the fees and pick a service (optional: otherwise the default service is used).")}</p>
            )}
          </Section>
        ) : null}
      </div>
    </DialogForm>
  )
}

/* =====================================================================
 * Carrier connections and settings (Cài đặt > Vận chuyển)
 * ===================================================================== */

type GhnForm = {
  token: string
  hasToken: boolean
  shopId: number
  isSandbox: boolean
  apiBaseUrl: string | null
  requiredNote: string
  paymentTypeId: number
  declareValue: boolean
  offerAtCheckout: boolean
  checkoutName: string | null
  isEnabled: boolean
  webhookUrl: string | null
}
type GrabForm = {
  clientId: string | null
  clientSecret: string
  hasClientSecret: boolean
  isSandbox: boolean
  apiBaseUrl: string | null
  tokenUrl: string | null
  serviceType: string
  vehicleType: string
  paymentMethod: string
  senderName: string | null
  senderPhone: string | null
  senderEmail: string | null
  offerAtCheckout: boolean
  checkoutName: string | null
  webhookSecret: string | null
  isEnabled: boolean
  webhookUrl: string | null
}
type TestResult = { message: string; shops: { id: number; name: string; phone: string | null; address: string | null }[] }

function WebhookInfo({ url, secret, hint }: { url: string | null; secret?: string | null; hint: string }) {
  if (!url) return <p className="text-sm text-muted-foreground">{t("Save the settings once to get the webhook address.")}</p>
  return (
    <div className="grid gap-2 text-sm">
      <p className="text-muted-foreground">{hint}</p>
      <code className="block break-all rounded-md bg-muted px-2 py-1.5 text-xs">{url}</code>
      {secret ? (
        <p>
          {t("Authorization header value")}: <code className="break-all rounded bg-muted px-1 text-xs">{secret}</code>
        </p>
      ) : null}
    </div>
  )
}

export function GhnSettingsPage() {
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ["carrier-settings", "ghn"], queryFn: () => api<GhnForm>("/api/shipping-carriers/ghn/settings") })
  const [form, setForm] = useState<GhnForm | null>(null)
  const [test, setTest] = useState<TestResult | null>(null)
  useEffect(() => {
    if (query.data) setForm({ ...query.data, token: "" })
  }, [query.data])
  const save = useMutation({
    mutationFn: () => api("/api/shipping-carriers/ghn/settings", { method: "PUT", json: form }),
    onSuccess: () => {
      toast.success(t("GHN settings saved"))
      void queryClient.invalidateQueries({ queryKey: ["carrier-settings"] })
      void queryClient.invalidateQueries({ queryKey: ["shipping", "providers"] })
      close()
    },
  })
  const check = useMutation({
    mutationFn: () => api<TestResult>("/api/shipping-carriers/ghn/test", { method: "POST", json: form }),
    onSuccess: setTest,
  })
  if (!form) return <DialogLoading title="Giao Hàng Nhanh (GHN)" error={query.error} />
  const set = (patch: Partial<GhnForm>) => setForm({ ...form, ...patch })
  return (
    <DialogForm
      title="Giao Hàng Nhanh (GHN)"
      description={t("Connect the shop's GHN account: book shipments, print labels, price at checkout and get statuses automatically.")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
      submitLabel={t("Save configuration")}
      extra={
        <Button type="button" variant="outline" disabled={check.isPending} onClick={() => check.mutate()}>
          {check.isPending ? t("Checking…") : t("Test connection")}
        </Button>
      }
    >
      <div className="grid gap-6">
        {test ? (
          <Alert>
            <AlertTitle>{translateMessage(test.message)}</AlertTitle>
            {test.shops.length ? (
              <AlertDescription>
                <ul className="mt-1 grid gap-1">
                  {test.shops.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant={s.id === form.shopId ? "default" : "outline"} size="sm" onClick={() => set({ shopId: s.id })}>
                        {s.id}
                      </Button>
                      <span>
                        {s.name} {s.address ? <span className="text-muted-foreground">· {s.address}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            ) : null}
          </Alert>
        ) : null}
        <Section title={t("Connection")}>
          <SwitchField id="ghn-enabled" label={t("Enable GHN")} description={t("Lets staff book GHN shipments from the order page.")} checked={form.isEnabled} onCheckedChange={(isEnabled) => set({ isEnabled })} />
          <SwitchField
            id="ghn-sandbox"
            label={t("Test environment")}
            description={t("Uses dev-online-gateway.ghn.vn with a test account (5sao.ghn.dev). Turn off in production.")}
            checked={form.isSandbox}
            onCheckedChange={(isSandbox) => set({ isSandbox })}
          />
          <Field label={t("API token")} htmlFor="ghn-token" hint={form.hasToken ? t("Token saved. Leave empty to keep it.") : t("GHN portal: Shop owner > View API token.")}>
            <Input id="ghn-token" type="password" autoComplete="off" value={form.token} onChange={(e) => set({ token: e.target.value })} placeholder={form.hasToken ? "••••••••" : ""} />
          </Field>
          <Field label={t("Shop ID")} htmlFor="ghn-shop" hint={t("Sending shop on GHN; click “Test connection” to pick one.")}>
            <NumberInput id="ghn-shop" decimals={0} grouping={false} value={form.shopId || null} onValueChange={(v) => set({ shopId: v ?? 0 })} />
          </Field>
        </Section>
        <Section title={t("Booking")}>
          <Field label={t("Delivery instruction")} htmlFor="ghn-note">
            <SelectInput
              id="ghn-note"
              className="w-full"
              value={form.requiredNote}
              onValueChange={(requiredNote) => set({ requiredNote })}
              options={[
                { value: "CHOXEMHANGKHONGTHU", label: t("Receiver may look, not try") },
                { value: "CHOTHUHANG", label: t("Receiver may try the goods") },
                { value: "KHONGCHOXEMHANG", label: t("Receiver may not look") },
              ]}
            />
          </Field>
          <Field label={t("Who pays the delivery fee")} htmlFor="ghn-payer">
            <SelectInput
              id="ghn-payer"
              className="w-full"
              value={String(form.paymentTypeId)}
              onValueChange={(v) => set({ paymentTypeId: Number(v) })}
              options={[
                { value: "1", label: t("Shop pays") },
                { value: "2", label: t("Receiver pays") },
              ]}
            />
          </Field>
          <SwitchField id="ghn-declare" label={t("Declare goods value")} description={t("Declare the order value for compensation if lost or damaged (up to 5,000,000 VND; GHN charges insurance).")} checked={form.declareValue} onCheckedChange={(declareValue) => set({ declareValue })} />
        </Section>
        <Section title={t("Fee at checkout")}>
          <SwitchField
            id="ghn-checkout"
            label={t("Offer GHN to shoppers")}
            description={t("GHN's fee for the shopper's ward and the products' weight, from the first warehouse. GHN must be enabled in the shipping methods list.")}
            checked={form.offerAtCheckout}
            onCheckedChange={(offerAtCheckout) => set({ offerAtCheckout })}
          />
          <Field label={t("Display name")} htmlFor="ghn-name">
            <Input id="ghn-name" value={form.checkoutName ?? ""} onChange={(e) => set({ checkoutName: e.target.value })} />
          </Field>
        </Section>
        <Section title={t("Status webhook")}>
          <WebhookInfo url={form.webhookUrl} hint={t("Register this address in GHN (Settings > Webhook) so statuses arrive right away; without it the system asks GHN periodically.")} />
        </Section>
        <Section title={t("Advanced")}>
          <Field label={t("API address")} htmlFor="ghn-url" hint={t("Empty: GHN's production or test address.")}>
            <Input id="ghn-url" value={form.apiBaseUrl ?? ""} onChange={(e) => set({ apiBaseUrl: e.target.value })} placeholder="https://online-gateway.ghn.vn/shiip/public-api" />
          </Field>
        </Section>
      </div>
    </DialogForm>
  )
}

export function GrabSettingsPage() {
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ["carrier-settings", "grab"], queryFn: () => api<GrabForm>("/api/shipping-carriers/grab/settings") })
  const [form, setForm] = useState<GrabForm | null>(null)
  useEffect(() => {
    if (query.data) setForm({ ...query.data, clientSecret: "" })
  }, [query.data])
  const save = useMutation({
    mutationFn: () => api("/api/shipping-carriers/grab/settings", { method: "PUT", json: form }),
    onSuccess: () => {
      toast.success(t("GrabExpress settings saved"))
      void queryClient.invalidateQueries({ queryKey: ["carrier-settings"] })
      void queryClient.invalidateQueries({ queryKey: ["shipping", "providers"] })
      close()
    },
  })
  const check = useMutation({
    mutationFn: () => api<TestResult>("/api/shipping-carriers/grab/test", { method: "POST", json: form }),
    onSuccess: (r) => toast.success(translateMessage(r.message)),
  })
  if (!form) return <DialogLoading title="GrabExpress" error={query.error} />
  const set = (patch: Partial<GrabForm>) => setForm({ ...form, ...patch })
  return (
    <DialogForm
      title="GrabExpress"
      description={t("Fast in-city delivery by Grab drivers: book from the order page and follow the driver on a map. Needs a GrabExpress business agreement and a GrabPlatform account.")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
      submitLabel={t("Save configuration")}
      extra={
        <Button type="button" variant="outline" disabled={check.isPending} onClick={() => check.mutate()}>
          {check.isPending ? t("Checking…") : t("Test connection")}
        </Button>
      }
    >
      <div className="grid gap-6">
        <Section title={t("Connection")}>
          <SwitchField id="grab-enabled" label={t("Enable GrabExpress")} description={t("Lets staff book Grab drivers from the order page.")} checked={form.isEnabled} onCheckedChange={(isEnabled) => set({ isEnabled })} />
          <SwitchField id="grab-sandbox" label={t("Test environment")} description={t("Uses Grab's sandbox (no real drivers). Turn off in production.")} checked={form.isSandbox} onCheckedChange={(isSandbox) => set({ isSandbox })} />
          <Field label="Client ID" htmlFor="grab-id">
            <Input id="grab-id" autoComplete="off" value={form.clientId ?? ""} onChange={(e) => set({ clientId: e.target.value })} />
          </Field>
          <Field label="Client secret" htmlFor="grab-secret" hint={form.hasClientSecret ? t("Saved. Leave empty to keep it.") : undefined}>
            <Input id="grab-secret" type="password" autoComplete="off" value={form.clientSecret} onChange={(e) => set({ clientSecret: e.target.value })} placeholder={form.hasClientSecret ? "••••••••" : ""} />
          </Field>
        </Section>
        <Section title={t("Driver booking")}>
          <Field label={t("Service type")} htmlFor="grab-service">
            <SelectInput
              id="grab-service"
              className="w-full"
              value={form.serviceType}
              onValueChange={(serviceType) => set({ serviceType })}
              options={[
                { value: "INSTANT", label: t("Instant (INSTANT)") },
                { value: "SAME_DAY", label: t("Same day (SAME_DAY)") },
                { value: "BULK", label: t("Multi-stop (BULK)") },
              ]}
            />
          </Field>
          <Field label={t("Vehicle")} htmlFor="grab-vehicle" hint={t("As agreed with Grab, e.g. BIKE, CAR.")}>
            <Input id="grab-vehicle" value={form.vehicleType} onChange={(e) => set({ vehicleType: e.target.value })} />
          </Field>
          <Field label={t("Fee payment")} htmlFor="grab-pay">
            <SelectInput
              id="grab-pay"
              className="w-full"
              value={form.paymentMethod}
              onValueChange={(paymentMethod) => set({ paymentMethod })}
              options={[
                { value: "CASHLESS", label: t("Billed to the shop by Grab (CASHLESS)") },
                { value: "CASH", label: t("Cash to the driver (CASH)") },
              ]}
            />
          </Field>
          <Field label={t("Sender's name")} htmlFor="grab-sname" hint={t("Empty: the warehouse contact.")}>
            <Input id="grab-sname" value={form.senderName ?? ""} onChange={(e) => set({ senderName: e.target.value })} />
          </Field>
          <Field label={t("Sender phone")} htmlFor="grab-sphone">
            <Input id="grab-sphone" value={form.senderPhone ?? ""} onChange={(e) => set({ senderPhone: e.target.value })} />
          </Field>
          <Field label={t("Sender's email")} htmlFor="grab-semail">
            <Input id="grab-semail" type="email" value={form.senderEmail ?? ""} onChange={(e) => set({ senderEmail: e.target.value })} />
          </Field>
        </Section>
        <Section title={t("Fee at checkout")}>
          <SwitchField
            id="grab-checkout"
            label={t("Offer Grab to shoppers")}
            description={t("Only for addresses in the same province as the first warehouse; Grab quotes the fee by distance. GrabExpress must be enabled in the shipping methods list.")}
            checked={form.offerAtCheckout}
            onCheckedChange={(offerAtCheckout) => set({ offerAtCheckout })}
          />
          <Field label={t("Display name")} htmlFor="grab-name">
            <Input id="grab-name" value={form.checkoutName ?? ""} onChange={(e) => set({ checkoutName: e.target.value })} />
          </Field>
        </Section>
        <Section title={t("Status webhook")}>
          <WebhookInfo url={form.webhookUrl} secret={form.webhookSecret} hint={t("Give Grab this address and the Authorization header value so driver positions and statuses arrive right away.")} />
          <Field label={t("Webhook secret")} htmlFor="grab-wh" hint={t("Leave empty to generate one.")}>
            <Input id="grab-wh" value={form.webhookSecret ?? ""} onChange={(e) => set({ webhookSecret: e.target.value })} />
          </Field>
        </Section>
        <Section title={t("Advanced")}>
          <Field label={t("API address")} htmlFor="grab-url" hint={t("Empty: Grab's production or sandbox address.")}>
            <Input id="grab-url" value={form.apiBaseUrl ?? ""} onChange={(e) => set({ apiBaseUrl: e.target.value })} placeholder="https://partner-api.grab.com/grab-express" />
          </Field>
          <Field label={t("Token address")} htmlFor="grab-token">
            <Input id="grab-token" value={form.tokenUrl ?? ""} onChange={(e) => set({ tokenUrl: e.target.value })} placeholder="https://partner-api.grab.com/grabid/v1/oauth2/token" />
          </Field>
        </Section>
      </div>
    </DialogForm>
  )
}

type ShipmentSettings = {
  setOrderShipping: boolean
  deliveredOrderStatus: number
  defaultWeight: number
  defaultLength: number
  defaultWidth: number
  defaultHeight: number
  syncMinutes: number
  liveSyncSeconds: number
  mapTileUrl: string
  mapAttribution: string
  geocoderUrl: string
}

export function ShipmentSettingsPage() {
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ["shipment-settings"], queryFn: () => api<ShipmentSettings>("/api/shipments/settings") })
  const [form, setForm] = useState<ShipmentSettings | null>(null)
  useEffect(() => {
    if (query.data) setForm(query.data)
  }, [query.data])
  const save = useMutation({
    mutationFn: () => api("/api/shipments/settings", { method: "PUT", json: form }),
    onSuccess: () => {
      toast.success(t("Delivery settings saved"))
      void queryClient.invalidateQueries({ queryKey: ["shipment-settings"] })
      void queryClient.invalidateQueries({ queryKey: ["map-settings"] })
      close()
    },
  })
  if (!form) return <DialogLoading title={t("Delivery settings")} error={query.error} />
  const set = (patch: Partial<ShipmentSettings>) => setForm({ ...form, ...patch })
  const int = (key: keyof ShipmentSettings) => (v: number | null) => set({ [key]: v ?? 0 } as Partial<ShipmentSettings>)
  return (
    <DialogForm
      title={t("Delivery settings")}
      description={t("Order status from shipments, default parcel, status polling and maps.")}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
    >
      <div className="grid gap-6">
        <Section title={t("Order status")}>
          <SwitchField
            id="set-shipping"
            label={t("Move the order to “Shipping”")}
            description={t("When a shipment is created for a new / paid / invoiced order.")}
            checked={form.setOrderShipping}
            onCheckedChange={(setOrderShipping) => set({ setOrderShipping })}
          />
          <Field label={t("When fully delivered")} htmlFor="delivered" hint={t("Order status once every shipment is delivered and nothing is left to ship.")}>
            <SelectInput
              id="delivered"
              className="w-full"
              value={String(form.deliveredOrderStatus)}
              onValueChange={(v) => set({ deliveredOrderStatus: Number(v) })}
              options={[
                { value: "60", label: t("Sent to carrier") },
                { value: "70", label: t("Complete") },
                { value: "50", label: t("Shipping (unchanged)") },
              ]}
            />
          </Field>
        </Section>
        <Section title={t("Default parcel")} description={t("Used when a product has no weight.")}>
          <Field label={t("Weight (grams)")} htmlFor="dw">
            <NumberInput id="dw" decimals={0} value={form.defaultWeight} onValueChange={int("defaultWeight")} />
          </Field>
          <Field label={t("Size (cm)")} htmlFor="dl" hint={t("Length × width × height")}>
            <div className="flex items-center gap-2">
              <NumberInput id="dl" className="w-24" decimals={0} aria-label={t("Length")} value={form.defaultLength} onValueChange={int("defaultLength")} />
              ×
              <NumberInput className="w-24" decimals={0} aria-label={t("Width")} value={form.defaultWidth} onValueChange={int("defaultWidth")} />
              ×
              <NumberInput className="w-24" decimals={0} aria-label={t("Height")} value={form.defaultHeight} onValueChange={int("defaultHeight")} />
            </div>
          </Field>
        </Section>
        <Section title={t("Status sync")} description={t("Besides webhooks, the system asks carriers about open shipments.")}>
          <Field label={t("Every (minutes)")} htmlFor="sync">
            <NumberInput id="sync" decimals={0} value={form.syncMinutes} onValueChange={int("syncMinutes")} />
          </Field>
          <Field label={t("While a driver is delivering (seconds)")} htmlFor="live" hint={t("Refreshes the Grab driver's position; at least 15 seconds.")}>
            <NumberInput id="live" decimals={0} value={form.liveSyncSeconds} onValueChange={int("liveSyncSeconds")} />
          </Field>
        </Section>
        <Section title={t("Map")} description={t("OpenStreetMap by default (free, open source). Busy stores should use their own tile server.")}>
          <Field label={t("Tile layer")} htmlFor="tiles" hint={t("Tile address like https://…/{z}/{x}/{y}.png")}>
            <Input id="tiles" value={form.mapTileUrl} onChange={(e) => set({ mapTileUrl: e.target.value })} />
          </Field>
          <Field label={t("Map attribution")} htmlFor="attr">
            <Input id="attr" value={form.mapAttribution} onChange={(e) => set({ mapAttribution: e.target.value })} />
          </Field>
          <Field label={t("Geocoding service")} htmlFor="geo" hint={t("Nominatim server (coordinates from addresses). Empty to turn off.")}>
            <Input id="geo" value={form.geocoderUrl} onChange={(e) => set({ geocoderUrl: e.target.value })} />
          </Field>
        </Section>
      </div>
    </DialogForm>
  )
}
