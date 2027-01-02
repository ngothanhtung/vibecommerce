import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { useParams } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { t, translateMessage } from "@/lib/i18n"
import { Field, Section, SelectInput, SwitchField } from "@/components/common"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Input } from "@/components/ui/input"

type Address = {
  contactName: string | null
  phone: string | null
  addressLine1: string | null
  addressLine2: string | null
  city: string | null
  zipCode: string | null
  districtId: number | null
  stateOrProvinceId: number | null
  countryId: string | null
}

/** `billing` null = the same as the delivery address; `problem` = why they can no longer change. */
type Addresses = { shipping: Address; billing: Address | null; problem: string | null }

type Named = { id: number; name: string }

const complete = (a: Address) => !!(a.contactName?.trim() && a.addressLine1?.trim() && a.countryId && a.stateOrProvinceId)

function AddressFields({ id, value, onChange }: { id: string; value: Address; onChange: (next: Address) => void }) {
  const set = (patch: Partial<Address>) => onChange({ ...value, ...patch })
  const countries = useQuery({ queryKey: ["countries-shipping"], queryFn: () => api<{ id: string; name: string }[]>("/api/countries?shippingEnabled=true") })
  const states = useQuery({
    queryKey: ["states", value.countryId],
    queryFn: () => api<Named[]>(`/api/countries/${value.countryId}/states-provinces`),
    enabled: !!value.countryId,
  })
  const districts = useQuery({
    queryKey: ["districts", value.stateOrProvinceId],
    queryFn: () => api<Named[]>(`/api/states-provinces/${value.stateOrProvinceId}/districts`),
    enabled: !!value.stateOrProvinceId,
  })
  // Vietnamese addresses have neither; others keep what the customer typed.
  const foreign = value.countryId !== "VN"

  return (
    <>
      <Field label={t("Recipient")} htmlFor={`${id}-name`} required>
        <Input id={`${id}-name`} value={value.contactName ?? ""} onChange={(e) => set({ contactName: e.target.value })} />
      </Field>
      <Field label={t("Phone")} htmlFor={`${id}-phone`}>
        <Input id={`${id}-phone`} type="tel" value={value.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} />
      </Field>
      <Field label={t("Address")} htmlFor={`${id}-line1`} required>
        <Input id={`${id}-line1`} value={value.addressLine1 ?? ""} onChange={(e) => set({ addressLine1: e.target.value })} />
      </Field>
      {foreign || value.addressLine2 ? (
        <Field label={t("Address (line 2)")} htmlFor={`${id}-line2`}>
          <Input id={`${id}-line2`} value={value.addressLine2 ?? ""} onChange={(e) => set({ addressLine2: e.target.value })} />
        </Field>
      ) : null}
      <Field label={t("Country")} htmlFor={`${id}-country`} required>
        <SelectInput
          id={`${id}-country`}
          className="w-full"
          value={value.countryId}
          onValueChange={(next) => set({ countryId: next, stateOrProvinceId: null, districtId: null })}
          options={(countries.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
        />
      </Field>
      <Field label={t("State / province")} htmlFor={`${id}-state`} required>
        <SelectInput
          id={`${id}-state`}
          className="w-full"
          value={value.stateOrProvinceId}
          onValueChange={(next) => set({ stateOrProvinceId: next ? Number(next) : null, districtId: null })}
          placeholder={t("— Choose —")}
          options={(states.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
        />
      </Field>
      {!foreign || districts.data?.length ? (
        <Field label={t("Ward / commune")} htmlFor={`${id}-district`}>
          <SelectInput
            id={`${id}-district`}
            className="w-full"
            value={value.districtId}
            onValueChange={(next) => set({ districtId: next ? Number(next) : null })}
            clearLabel={t("— Choose —")}
            options={(districts.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
          />
        </Field>
      ) : null}
      {foreign || value.city ? (
        <Field label={t("City")} htmlFor={`${id}-city`}>
          <Input id={`${id}-city`} value={value.city ?? ""} onChange={(e) => set({ city: e.target.value })} />
        </Field>
      ) : null}
      {foreign || value.zipCode ? (
        <Field label={t("Postal code")} htmlFor={`${id}-zip`}>
          <Input id={`${id}-zip`} value={value.zipCode ?? ""} onChange={(e) => set({ zipCode: e.target.value })} />
        </Field>
      ) : null}
    </>
  )
}

/** "Edit address": nested dialog over the order detail, while nothing has been handed to a carrier. */
export function OrderAddressPage() {
  const { id } = useParams()
  const addresses = useQuery({ queryKey: ["order", id, "addresses"], queryFn: () => api<Addresses>(`/api/orders/${id}/addresses`), gcTime: 0 })
  if (!addresses.data) return <DialogLoading title={t("Edit address")} error={addresses.error} />
  return <AddressForm orderId={id!} data={addresses.data} />
}

function AddressForm({ orderId, data }: { orderId: string; data: Addresses }) {
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const [shipping, setShipping] = useState(data.shipping)
  const [billing, setBilling] = useState(data.billing ?? data.shipping)
  const [same, setSame] = useState(!data.billing)

  const save = useMutation({
    mutationFn: () => api(`/api/orders/${orderId}/addresses`, { method: "PUT", json: { shipping, billing: same ? null : billing } }),
    onSuccess: () => {
      toast.success(t("Address saved"))
      queryClient.invalidateQueries({ queryKey: ["order", orderId] })
      queryClient.invalidateQueries({ queryKey: ["orders"] })
      close()
    },
  })

  return (
    <DialogForm
      title={t("Edit address")}
      description={t("Order #{0}", [orderId])}
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
      submitting={save.isPending}
      submitDisabled={!!data.problem || !complete(shipping) || (!same && !complete(billing))}
    >
      <div className="grid gap-4">
        <Alert>
          <TriangleAlertIcon aria-hidden />
          <AlertDescription>{data.problem ? translateMessage(data.problem) : t("The order's shipping fee and tax are not recalculated for the new address.")}</AlertDescription>
        </Alert>
        {data.problem ? null : (
          <>
            <Section title={t("Shipping address")}>
              <AddressFields id="shipping" value={shipping} onChange={setShipping} />
            </Section>
            <Section title={t("Billing address")}>
              <SwitchField
                id="billing-same"
                label={t("Same as shipping address")}
                checked={same}
                onCheckedChange={(next) => {
                  setSame(next)
                  if (!next && !data.billing) setBilling(shipping)
                }}
              />
              {same ? null : <AddressFields id="billing" value={billing} onChange={setBilling} />}
            </Section>
          </>
        )}
      </div>
    </DialogForm>
  )
}
