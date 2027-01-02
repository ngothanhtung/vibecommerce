import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ArrowRightIcon, CircleCheckIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { locale, t, translateMessage } from "@/lib/i18n"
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
  create: { label: t("Add new"), tone: "green" },
  update: { label: t("Update"), tone: "blue" },
  error: { label: t("Error"), tone: "red" },
}

const number = (value: number) => value.toLocaleString(locale)

/** "Import CSV": pick a file, see exactly what would change, then import all of it or nothing. */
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
      toast.success(t("{0} products added, {1} updated", [number(result.created), number(result.updated)]))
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
      title={t("Import products from CSV")}
      description={t("Export a CSV, edit it in Excel or Google Sheets, then import it back. Nothing is saved until you press import.")}
      onSubmit={(event) => {
        event.preventDefault()
        run.mutate()
      }}
      submitting={run.isPending}
      submitDisabled={!plan || !!plan.problem || plan.errors > 0 || changes === 0 || preview.isPending}
      submitLabel={changes > 0 ? t("Import {0} products", [number(changes)]) : t("In")}
    >
      <div className="grid gap-4">
        <Section title={t("CSV file")}>
          <Field label={t("Choose file")} htmlFor="import-file" hint={t("CSV UTF-8, at most 5,000 rows. A row with an existing Id or SKU updates that product; a new SKU adds a hidden product. Columns missing from the file are left as they are.")}>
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
              {t("Reading the file…")}
            </p>
          ) : null}
        </Section>

        {plan?.problem ? (
          <Alert variant="destructive">
            <TriangleAlertIcon aria-hidden />
            <AlertTitle>{t("This file cannot be read")}</AlertTitle>
            <AlertDescription>{translateMessage(plan.problem)}</AlertDescription>
          </Alert>
        ) : null}

        {plan && !plan.problem ? (
          <>
            {plan.errors > 0 ? (
              <Alert variant="destructive">
                <TriangleAlertIcon aria-hidden />
                <AlertTitle>{t("{0} rows with errors", [number(plan.errors)])}</AlertTitle>
                <AlertDescription>{t("Fix these rows in the file, then choose it again. No row is imported while there are errors.")}</AlertDescription>
              </Alert>
            ) : changes === 0 ? (
              <Alert>
                <CircleCheckIcon aria-hidden />
                <AlertDescription>{t("The file matches the current data, there is nothing to import.")}</AlertDescription>
              </Alert>
            ) : null}
            {plan.stockIgnored ? (
              <Alert>
                <TriangleAlertIcon aria-hidden />
                <AlertDescription>{t("Stock numbers in the file are not imported. Change stock with a stock document or a count.")}</AlertDescription>
              </Alert>
            ) : null}
            {plan.ignoredColumns.length ? (
              <Alert>
                <TriangleAlertIcon aria-hidden />
                <AlertDescription>{t("Unknown columns ignored: {0}", [plan.ignoredColumns.join(", ")])}</AlertDescription>
              </Alert>
            ) : null}
            <Section
              title={t("Preview")}
              description={t("{0} rows: {1} new, {2} updated, {3} unchanged, {4} with errors", [plan.total, plan.creates, plan.updates, plan.unchanged, plan.errors].map(number))}
            >
              {plan.rows.length ? (
                <Table aria-label={t("Preview")}>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-14">{t("Row")}</TableHead>
                      <TableHead className="w-28">{t("Result")}</TableHead>
                      <TableHead>{t("Products")}</TableHead>
                      <TableHead>{t("Change")}</TableHead>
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
                                {e.value ? ` “${e.value}”` : ""}: {translateMessage(e.message)}
                              </li>
                            ))}
                            {row.action === "error"
                              ? null
                              : row.changes.map((c) => (
                                  <li key={c.column} className="break-words">
                                    <span className="font-medium">{c.column}</span>{" "}
                                    {row.action === "update" ? (
                                      <>
                                        <span className="text-muted-foreground">{c.from ?? t("(empty)")}</span> <ArrowRightIcon className="inline size-3" aria-label="→" />{" "}
                                      </>
                                    ) : null}
                                    {c.to ?? t("(empty)")}
                                  </li>
                                ))}
                          </ul>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">{t("No row changes.")}</p>
              )}
              {plan.rows.length < plan.creates + plan.updates + plan.errors ? (
                <p className="text-sm text-muted-foreground">{t("Only the first {0} rows are shown; the others are imported too.", [number(plan.rows.length)])}</p>
              ) : null}
            </Section>
          </>
        ) : null}
      </div>
    </DialogForm>
  )
}
