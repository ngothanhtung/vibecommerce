import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { MailIcon, WandSparklesIcon } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { ErrorState, Field, PageHeader, Section, SelectInput } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { CURRENCIES, currencyLabel } from "@/lib/format"
import { t } from "@/lib/i18n"
import { useSession } from "@/lib/session"
import { NumberInput } from "@/components/number-input"

type Setting = { key: string; value: string }

// Labels for the settings this store uses. Unknown keys are still editable as plain text.
const KNOWN: Record<string, { label: string; hint?: string; type?: "bool" | "number" | "culture" | "currency" }> = {
  "Global.CurrencyCulture": { label: t("Tiền tệ"), hint: t("Chỉ đổi cách hiển thị: giá đã nhập giữ nguyên con số, không quy đổi."), type: "currency" },
  "Global.CurrencyDecimalPlace": { label: t("Số chữ số thập phân của giá"), type: "number" },
  "Global.DefaultCultureUI": { label: t("Ngôn ngữ mặc định của cửa hàng"), type: "culture" },
  "Global.DefaultCultureAdminUI": { label: t("Ngôn ngữ mặc định của quản trị cũ"), type: "culture" },
  "Global.AssetVersion": { label: t("Phiên bản tài nguyên tĩnh"), hint: t("Tăng số này để trình duyệt tải lại CSS/JS.") },
  "Global.AssetBundling": { label: t("Gộp và nén CSS/JS"), type: "bool" },
  "Catalog.ProductPageSize": { label: t("Số sản phẩm mỗi trang danh mục"), type: "number" },
  "Catalog.IsProductPriceIncludeTax": { label: t("Giá sản phẩm đã gồm thuế"), type: "bool" },
  "Catalog.IsCommentsRequireApproval": { label: t("Bình luận cần duyệt trước khi hiện"), type: "bool" },
  "Catalog.MinimumProductQuantityForHighlighting": { label: t("Ngưỡng cảnh báo sắp hết hàng"), type: "number" },
  "Orders.ReturnRequestsEnabled": { label: t("Cho phép khách gửi yêu cầu trả hàng"), type: "bool" },
  "Orders.ReturnRequestDays": { label: t("Số ngày được yêu cầu trả hàng"), hint: t("Tính từ ngày đặt đơn; 0 = không giới hạn. Chỉ đơn đã gửi vận chuyển hoặc hoàn tất mới trả được."), type: "number" },
  "Orders.ReturnRequestNumberMask": { label: t("Mẫu số yêu cầu trả hàng"), hint: t("Ví dụ TH-{YYYY}{MM}-{ID}. Dùng được {ID}, {YYYY}, {YY}, {MM}, {DD}.") },
  "Orders.ReturnRequestNotifyEmail": { label: t("Email nhận thông báo trả hàng"), hint: t("Cửa hàng nhận email khi có yêu cầu mới; để trống để tắt.") },
}

/** Languages offered next to the saved one (each named in its own language). */
const CULTURE_LABEL: Record<string, string> = { "en-US": "English (en-US)", "ja-JP": "日本語 (ja-JP)", "ko-KR": "한국어 (ko-KR)" }

const GROUP_LABEL: Record<string, string> = { Global: t("Chung"), Catalog: t("Sản phẩm"), Tax: t("Thuế"), ShippingTableRate: t("Vận chuyển"), News: t("Tin tức"), Localization: t("Ngôn ngữ"), Orders: t("Đơn hàng & trả hàng") }

export default function SettingsPage() {
  const session = useSession()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ["settings"], queryFn: () => api<Setting[]>("/api/appsettings") })
  const [values, setValues] = useState<Record<string, string>>({})

  useEffect(() => {
    if (query.data) setValues(Object.fromEntries(query.data.map((s) => [s.key, s.value])))
  }, [query.data])

  const groups = useMemo(() => {
    const map = new Map<string, Setting[]>()
    for (const s of query.data ?? []) {
      const group = s.key.split(".")[0]
      map.set(group, [...(map.get(group) ?? []), s])
    }
    return [...map.entries()]
  }, [query.data])

  const dirty = query.data?.filter((s) => values[s.key] !== s.value) ?? []

  const save = useMutation({
    mutationFn: () => api("/api/appsettings", { method: "PUT", json: Object.entries(values).map(([key, value]) => ({ key, value })) }),
    onSuccess: () => {
      toast.success(t("Đã lưu cài đặt"))
      queryClient.invalidateQueries({ queryKey: ["settings"] })
      queryClient.invalidateQueries({ queryKey: ["session"] })
    },
  })

  if (query.error) return <ErrorState error={query.error} />

  return (
    <>
      <PageHeader
        title={t("Cài đặt")}
        description={t("Thay đổi có hiệu lực ngay sau khi lưu.")}
        actions={
          <>
            {session.isAdmin ? (
              <Button variant="outline" render={<Link to="/setup" />}>
                <WandSparklesIcon />
                {t("Chạy lại thiết lập")}
              </Button>
            ) : null}
            <Button variant="outline" render={<Link to="/settings/email" />}>
              <MailIcon />
              {t("Email gửi đi")}
            </Button>
            <Button disabled={!dirty.length || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? t("Đang lưu…") : dirty.length ? t("Lưu {0} thay đổi", [dirty.length]) : t("Lưu cài đặt")}
            </Button>
          </>
        }
      />
      {!query.data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-3">
          {groups.map(([group, settings]) => (
            <Section key={group} title={GROUP_LABEL[group] ?? group}>
              {settings.map((s) => {
                const meta = KNOWN[s.key]
                const id = `setting-${s.key}`
                const value = values[s.key] ?? ""
                const onChange = (next: string) => setValues((v) => ({ ...v, [s.key]: next }))
                return (
                  <Field key={s.key} label={meta?.label ?? s.key} htmlFor={id} hint={meta?.hint ?? (meta ? s.key : undefined)}>
                    {meta?.type === "bool" ? (
                      <SelectInput
                        id={id}
                        className="w-full"
                        value={value.toLowerCase()}
                        onValueChange={onChange}
                        options={[
                          { value: "true", label: t("Bật") },
                          { value: "false", label: t("Tắt") },
                        ]}
                      />
                    ) : meta?.type === "currency" ? (
                      <SelectInput
                        id={id}
                        className="w-full"
                        value={value}
                        onValueChange={(next) => {
                          const decimals = CURRENCIES.find((c) => c.culture === next)?.decimals
                          setValues((v) => ({ ...v, [s.key]: next, ...(decimals === undefined ? {} : { "Global.CurrencyDecimalPlace": String(decimals) }) }))
                        }}
                        options={[
                          ...CURRENCIES.map((c) => ({ value: c.culture, label: currencyLabel(c) })),
                          ...(value && !CURRENCIES.some((c) => c.culture === value) ? [{ value, label: value }] : []),
                        ]}
                      />
                    ) : meta?.type === "culture" ? (
                      <SelectInput
                        id={id}
                        className="w-full"
                        value={value}
                        onValueChange={onChange}
                        options={[...new Set(["vi-VN", ...Object.keys(CULTURE_LABEL), value])]
                          .filter(Boolean)
                          .map((c) => ({ value: c, label: c === "vi-VN" ? t("Tiếng Việt (vi-VN)") : (CULTURE_LABEL[c] ?? c) }))}
                      />
                    ) : (
                      meta?.type === "number" ? (
                      <NumberInput id={id} decimals={0} value={value === "" ? null : Number(value)} onValueChange={(v) => onChange(v === null ? "" : String(v))} />
                    ) : (
                      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
                    )
                    )}
                  </Field>
                )
              })}
            </Section>
          ))}
        </div>
      )}
    </>
  )
}
