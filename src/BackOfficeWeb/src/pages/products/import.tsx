import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ArrowRightIcon, CircleCheckIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { locale, t } from "@/lib/i18n"
import { Field, Section } from "@/components/common"
import { DialogForm, useRouteDialog } from "@/components/form-dialog"
import { StatusDot, type StatusTone } from "@/components/status"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

type Preview = {
  /** Why the file cannot be read at all. */
  problem: string | null
  fingerprint: string | null
  total: number
  creates: number
  updates: number
  unchanged: number
  errors: number
  ignoredColumns: string[]
  stockIgnored: boolean
  rows: {
    line: number
    action: "create" | "update" | "unchanged" | "error"
    id: number | null
    name: string | null
    sku: string | null
    changes: { column: string; from: string | null; to: string | null }[]
    errors: { column: string; value: string | null; message: string }[]
  }[]
}

const ACTION: Record<string, { label: string; tone: StatusTone }> = {
  create: { label: t("Thêm mới"), tone: "green" },
  update: { label: t("Cập nhật"), tone: "blue" },
  error: { label: t("Lỗi"), tone: "red" },
}

const number = (value: number) => value.toLocaleString(locale)

/** "Nhập CSV": pick a file, see exactly what would change, then import all of it or nothing. */
export default function ProductImportPage() {
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)

  const form = (picked: File, fingerprint?: string) => {
    const data = new FormData()
    data.append("file", picked)
    if (fingerprint) data.append("fingerprint", fingerprint)
    return data
  }
  const preview = useMutation({
    mutationFn: (picked: File) => api<Preview>("/api/products/import/preview", { method: "POST", form: form(picked) }),
  })
  const run = useMutation({
    mutationFn: () => api<{ created: number; updated: number }>("/api/products/import", { method: "POST", form: form(file!, preview.data!.fingerprint!) }),
    onSuccess: (result) => {
      toast.success(t("Đã thêm {0} và cập nhật {1} sản phẩm", [number(result.created), number(result.updated)]))
      queryClient.invalidateQueries({ queryKey: ["products"] })
      queryClient.invalidateQueries({ queryKey: ["product"] })
      close()
    },
    // Most likely the products changed since the preview: show the new one.
    onError: () => file && preview.mutate(file),
  })

  const plan = file ? preview.data : undefined
  const changes = plan ? plan.creates + plan.updates : 0

  return (
    <DialogForm
      title={t("Nhập sản phẩm từ CSV")}
      description={t("Xuất CSV, sửa trong Excel hoặc Google Sheets, rồi nhập lại. Chưa có gì được lưu cho tới khi bạn bấm nhập.")}
      onSubmit={(event) => {
        event.preventDefault()
        run.mutate()
      }}
      submitting={run.isPending}
      submitDisabled={!plan || !!plan.problem || plan.errors > 0 || changes === 0 || preview.isPending}
      submitLabel={changes > 0 ? t("Nhập {0} sản phẩm", [number(changes)]) : t("Nhập")}
    >
      <div className="grid gap-4">
        <Section title={t("File CSV")}>
          <Field label={t("Chọn file")} htmlFor="import-file" hint={t("CSV UTF-8, tối đa 5.000 dòng. Dòng có Id hoặc SKU đã có sẽ cập nhật sản phẩm đó; SKU mới sẽ thêm sản phẩm ở trạng thái ẩn. Cột không có trong file được giữ nguyên.")}>
            <Input
              id="import-file"
              type="file"
              accept=".csv,text/csv"
              disabled={preview.isPending || run.isPending}
              // The same file, edited again, must be pickable again.
              onClick={(e) => {
                e.currentTarget.value = ""
              }}
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null
                setFile(picked)
                preview.reset()
                if (picked) preview.mutate(picked)
              }}
            />
          </Field>
          {preview.isPending ? (
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {t("Đang đọc file…")}
            </p>
          ) : null}
        </Section>

        {plan?.problem ? (
          <Alert variant="destructive">
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>{t("Không đọc được file này")}</AlertTitle>
            <AlertDescription>{t(plan.problem)}</AlertDescription>
          </Alert>
        ) : null}

        {plan && !plan.problem ? (
          <>
            {plan.errors > 0 ? (
              <Alert variant="destructive">
                <TriangleAlertIcon aria-hidden />
                <AlertTitle>{t("Có {0} dòng lỗi", [number(plan.errors)])}</AlertTitle>
                <AlertDescription>{t("Sửa các dòng này trong file rồi chọn lại file. Khi còn lỗi, không dòng nào được nhập.")}</AlertDescription>
              </Alert>
            ) : changes === 0 ? (
              <Alert>
                <CircleCheckIcon aria-hidden />
                <AlertDescription>{t("File giống hệt dữ liệu hiện có, không có gì để nhập.")}</AlertDescription>
              </Alert>
            ) : null}
            {plan.stockIgnored ? (
              <Alert>
                <TriangleAlertIcon aria-hidden />
                <AlertDescription>{t("Số tồn kho trong file không được nhập. Hãy đổi tồn kho bằng phiếu kho hoặc kiểm kê.")}</AlertDescription>
              </Alert>
            ) : null}
            {plan.ignoredColumns.length ? (
              <Alert>
                <TriangleAlertIcon aria-hidden />
                <AlertDescription>{t("Bỏ qua các cột không nhận ra: {0}", [plan.ignoredColumns.join(", ")])}</AlertDescription>
              </Alert>
            ) : null}
            <Section
              title={t("Xem trước")}
              description={t("{0} dòng: {1} thêm mới, {2} cập nhật, {3} không đổi, {4} lỗi", [plan.total, plan.creates, plan.updates, plan.unchanged, plan.errors].map(number))}
            >
              {plan.rows.length ? (
                <Table aria-label={t("Xem trước")}>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-14">{t("Dòng")}</TableHead>
                      <TableHead className="w-28">{t("Kết quả")}</TableHead>
                      <TableHead>{t("Sản phẩm")}</TableHead>
                      <TableHead>{t("Thay đổi")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plan.rows.map((row) => (
                      <TableRow key={row.line}>
                        <TableCell className="align-top text-muted-foreground tabular-nums">{row.line}</TableCell>
                        <TableCell className="align-top">
                          <StatusDot tone={ACTION[row.action]?.tone ?? "grey"}>{ACTION[row.action]?.label ?? row.action}</StatusDot>
                        </TableCell>
                        <TableCell className="min-w-40 align-top whitespace-normal">
                          {row.name ?? "—"}
                          <span className="block text-muted-foreground">{[row.id ? `#${row.id}` : null, row.sku].filter(Boolean).join(" · ")}</span>
                        </TableCell>
                        <TableCell className="min-w-64 align-top whitespace-normal">
                          <ul className="grid gap-1">
                            {row.errors.map((e, i) => (
                              <li key={`e${i}`} className="text-destructive">
                                <span className="font-medium">{e.column}</span>
                                {e.value ? ` “${e.value}”` : ""}: {t(e.message)}
                              </li>
                            ))}
                            {row.action === "error"
                              ? null
                              : row.changes.map((c) => (
                                  <li key={c.column} className="break-words">
                                    <span className="font-medium">{c.column}</span>{" "}
                                    {row.action === "update" ? (
                                      <>
                                        <span className="text-muted-foreground">{c.from ?? t("(trống)")}</span> <ArrowRightIcon className="inline size-3" aria-label="→" />{" "}
                                      </>
                                    ) : null}
                                    {c.to ?? t("(trống)")}
                                  </li>
                                ))}
                          </ul>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">{t("Không có dòng nào thay đổi.")}</p>
              )}
              {plan.rows.length < plan.creates + plan.updates + plan.errors ? (
                <p className="text-sm text-muted-foreground">{t("Chỉ hiện {0} dòng đầu; các dòng còn lại vẫn được nhập.", [number(plan.rows.length)])}</p>
              ) : null}
            </Section>
          </>
        ) : null}
      </div>
    </DialogForm>
  )
}
