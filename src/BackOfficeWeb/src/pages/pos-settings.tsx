import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { t } from "@/lib/i18n"
import { useCan } from "@/lib/session"
import { ErrorState, Field, PageHeader, Section, SelectInput, SwitchField } from "@/components/common"
import { NumberInput } from "@/components/number-input"
import { MediaLibraryDialog } from "@/components/media-library"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"

/** PosSettings (app settings "Pos.*"); walkInCustomerId is kept by the server. */
type PosSettings = {
  vietQrBankBin: string | null
  vietQrAccountNumber: string | null
  vietQrAccountName: string | null
  vietQrContentPrefix: string | null
  receiptHeader: string | null
  receiptFooter: string | null
  receiptTaxCode: string | null
  /** File name of a library image. */
  receiptLogo: string | null
  receiptQrUrl: string | null
  walkInCustomerId: number
  vietQrConfigured: boolean
  /** Restaurant registers: % of the bill after discounts (0 = none). */
  serviceChargePercent: number
  serviceChargeDineInOnly: boolean
}

type VietQrBank = { bin: string; code: string; shortName: string }

type PosSettingsPage = { settings: PosSettings; banks: VietQrBank[]; logoUrl: string | null }

/** How the bank prints the account holder (the server stores it the same way). */
const bankText = (value: string | null) =>
  (value ?? "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()

/** "System > Point of sale > Settings": VietQR receiving account and receipt texts of the cash registers. */
export function PosSettingsPage() {
  const queryClient = useQueryClient()
  const canManage = useCan()("pos.manage")
  const page = useQuery({ queryKey: ["pos-settings"], queryFn: () => api<PosSettingsPage>("/api/pos/settings") })
  const [form, setForm] = useState<PosSettings | null>(null)
  const [loaded, setLoaded] = useState<PosSettings | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [logoPicker, setLogoPicker] = useState(false)
  /** Preview of a logo picked but not saved yet. */
  const [pickedLogo, setPickedLogo] = useState<{ fileName: string; url: string } | null>(null)
  // Loaded or saved settings replace the form (adjusting state while rendering, as React recommends).
  if (page.data && page.data.settings !== loaded) {
    setLoaded(page.data.settings)
    setForm(page.data.settings)
  }

  const save = useMutation({
    mutationFn: (value: PosSettings) => api<PosSettings>("/api/pos/settings", { method: "PUT", json: value }),
    meta: { silent: true },
    onSuccess: () => {
      setError(null)
      toast.success(t("POS settings saved"))
      queryClient.invalidateQueries({ queryKey: ["pos-settings"] })
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  })

  if (page.error) return <ErrorState error={page.error} />
  if (!form || !page.data) return <Skeleton className="h-96" />

  const set = <K extends keyof PosSettings>(key: K, value: PosSettings[K]) => setForm((f) => (f ? { ...f, [key]: value } : f))
  const dirty = JSON.stringify(form) !== JSON.stringify(page.data.settings)
  const holder = bankText(form.vietQrAccountName)
  const prefix = bankText(form.vietQrContentPrefix) || "VIBE"
  const logoPreview = !form.receiptLogo ? null : pickedLogo?.fileName === form.receiptLogo ? pickedLogo.url : form.receiptLogo === page.data.settings.receiptLogo ? page.data.logoUrl : null

  return (
    <>
      <PageHeader
        title={t("Point of sale settings")}
        description={t("The VietQR receiving account and the receipt texts of every cash register. Changes apply to the registers' next request.")}
        actions={
          canManage ? (
            <Button disabled={!dirty || save.isPending} onClick={() => save.mutate(form)}>
              {save.isPending ? t("Saving…") : t("Save settings")}
            </Button>
          ) : null
        }
      />
      {error ? (
        <Alert variant="destructive" className="mb-6">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Section
          title={t("VietQR transfer")}
          description={
            page.data.settings.vietQrConfigured
              ? t("Cash registers show a VietQR code with the amount and note for the customer to scan with a banking app.")
              : t("No receiving account yet: cash registers take cash only.")
          }
        >
          <Field label={t("Bank")} htmlFor="pos-bank">
            <SelectInput
              id="pos-bank"
              className="w-full"
              value={form.vietQrBankBin ?? ""}
              onValueChange={(value) => set("vietQrBankBin", value || null)}
              clearLabel={t("No VietQR")}
              disabled={!canManage}
              options={page.data.banks.map((bank) => ({ value: bank.bin, label: `${bank.shortName} (${bank.code})` }))}
            />
          </Field>
          <Field label={t("Account number")} htmlFor="pos-account">
            <Input
              id="pos-account"
              value={form.vietQrAccountNumber ?? ""}
              onChange={(e) => set("vietQrAccountNumber", e.target.value)}
              disabled={!canManage}
              inputMode="numeric"
              autoComplete="off"
            />
          </Field>
          <Field
            label={t("Account holder")}
            htmlFor="pos-holder"
            hint={holder ? t("Saved as: {0}", [holder]) : t("As the bank prints it: upper case, no diacritics.")}
          >
            <Input id="pos-holder" value={form.vietQrAccountName ?? ""} onChange={(e) => set("vietQrAccountName", e.target.value)} disabled={!canManage} />
          </Field>
          <Field label={t("Transfer note prefix")} htmlFor="pos-prefix" hint={t("The transfer note is the prefix and the order number, e.g. {0}", [`${prefix} 1052`])}>
            <Input id="pos-prefix" value={form.vietQrContentPrefix ?? ""} onChange={(e) => set("vietQrContentPrefix", e.target.value)} disabled={!canManage} />
          </Field>
        </Section>

        <Section title={t("Receipt")} description={t("Printed on cash register receipts, with the name, address and phone of the register's warehouse.")}>
          <Field label={t("Receipt header")} htmlFor="pos-header" hint={t("E.g. the store name or a slogan.")}>
            <Textarea id="pos-header" rows={3} value={form.receiptHeader ?? ""} onChange={(e) => set("receiptHeader", e.target.value)} disabled={!canManage} />
          </Field>
          <Field label={t("Receipt footer")} htmlFor="pos-footer" hint={t("E.g. a thank-you note or the return policy.")}>
            <Textarea id="pos-footer" rows={3} value={form.receiptFooter ?? ""} onChange={(e) => set("receiptFooter", e.target.value)} disabled={!canManage} />
          </Field>
          <Field label={t("Tax ID")} htmlFor="pos-tax-code">
            <Input id="pos-tax-code" value={form.receiptTaxCode ?? ""} onChange={(e) => set("receiptTaxCode", e.target.value)} disabled={!canManage} />
          </Field>
          <Field label={t("Logo")} hint={t("Printed at the top of the receipt in black and white. Use an image on a white background, about 400 pixels wide.")}>
            <div className="flex flex-wrap items-center gap-3">
              {logoPreview ? <img src={logoPreview} alt="" className="h-16 max-w-48 rounded-md border object-contain p-1" /> : null}
              {canManage ? (
                <>
                  <Button type="button" variant="outline" onClick={() => setLogoPicker(true)}>
                    {form.receiptLogo ? t("Change logo") : t("Choose logo")}
                  </Button>
                  {form.receiptLogo ? (
                    <Button type="button" variant="ghost" onClick={() => set("receiptLogo", null)}>
                      {t("Remove logo")}
                    </Button>
                  ) : null}
                </>
              ) : !form.receiptLogo ? (
                <span className="text-sm text-muted-foreground">{t("None")}</span>
              ) : null}
            </div>
          </Field>
          <Field
            label={t("QR code link")}
            htmlFor="pos-qr-url"
            hint={t("Printed as a QR code at the bottom of the receipt, for example an order lookup or review page. {orderId} is replaced by the order number. Leave empty to print no QR code.")}
          >
            <Input
              id="pos-qr-url"
              value={form.receiptQrUrl ?? ""}
              onChange={(e) => set("receiptQrUrl", e.target.value)}
              disabled={!canManage}
              inputMode="url"
              placeholder="https://"
            />
          </Field>
        </Section>
        <Section title={t("Restaurant")} description={t("For restaurant registers.")}>
          <Field label={t("Service charge (%)")} htmlFor="pos-service-charge" hint={t("Charged on the items after discounts and added to the bill. 0 = none.")}>
            <NumberInput
              id="pos-service-charge"
              decimals={2}
              min={0}
              max={50}
              value={form.serviceChargePercent}
              disabled={!canManage}
              onValueChange={(value) => set("serviceChargePercent", value ?? 0)}
            />
          </Field>
          <SwitchField
            id="pos-service-charge-dine-in"
            label={t("Dine-in only")}
            description={t("Takeaway and delivery orders pay no service charge.")}
            checked={form.serviceChargeDineInOnly}
            disabled={!canManage}
            onCheckedChange={(value) => set("serviceChargeDineInOnly", value)}
          />
        </Section>
        <MediaLibraryDialog
          open={logoPicker}
          onOpenChange={setLogoPicker}
          uploadSource="library"
          onSelect={([image]) => {
            setLogoPicker(false)
            if (!image) return
            setPickedLogo({ fileName: image.fileName, url: image.url })
            set("receiptLogo", image.fileName)
          }}
        />
      </div>
    </>
  )
}
