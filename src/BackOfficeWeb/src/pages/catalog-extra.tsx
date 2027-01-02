import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { useEffect, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { slugify, useMoney } from "@/lib/format"
import { ConfirmAction } from "@/components/confirm"
import { DataTable, useUrlSort } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, Section, SelectInput } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FieldGroup } from "@/components/ui/field"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { DialogForm, DialogLoading, useRouteDialog } from "@/components/form-dialog"
import { usePageSize } from "@/lib/ui-store"
import { Can } from "@/lib/session"
import { t } from "@/lib/i18n"
import { NumberInput } from "@/components/number-input"
import { SearchInput } from "@/components/data-filter"
import { changedRows, PercentButton, SheetHint, SheetToolbar, useSheet } from "@/components/sheet"

/* ---------- Clone ---------- */

export function ProductClonePage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const source = useQuery({ queryKey: ["product-clone", id], queryFn: () => api<{ id: number; name: string }>(`/api/product-clone/${id}`) })
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    if (source.data) {
      const n = t("{0} (copy)", [source.data.name])
      setName(n)
      setSlug(slugify(n))
    }
  }, [source.data])

  const clone = useMutation({
    mutationFn: () => api<{ id: number }>("/api/product-clone", { method: "POST", json: { id: Number(id), name, slug } }),
    onSuccess: (result) => {
      toast.success(t("Created the copy “{0}”", [name]))
      // Continue in the new product's edit dialog; Back then returns to where the clone was started.
      navigate(`/products/${result.id}`, { replace: true })
    },
  })

  if (!source.data) return <DialogLoading title={t("Duplicate product")} error={source.error} />

  return (
    <DialogForm
      title={t("Duplicate product")}
      description={t("Creates a new product from “{0}” with the same price, description, categories, attributes and variations. Images are not copied.", [source.data.name])}
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim() && slug.trim()) clone.mutate()
      }}
      submitting={clone.isPending}
      submitLabel={t("Create copy")}
      submitDisabled={!name.trim() || !slug.trim()}
    >
      <FieldGroup>
        <Field label={t("Name")} htmlFor="clone-name" required>
          <Input
            id="clone-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              if (!touched) setSlug(slugify(e.target.value))
            }}
          />
        </Field>
        <Field label={t("Slug")} htmlFor="clone-slug" required hint={`/${slug}`}>
          <Input
            id="clone-slug"
            value={slug}
            onChange={(e) => {
              setTouched(true)
              setSlug(e.target.value)
            }}
          />
        </Field>
      </FieldGroup>
    </DialogForm>
  )
}

/* ---------- Bulk prices ---------- */

type PriceRow = { id: number; name: string; sku: string | null; price: number; oldPrice: number | null; specialPrice: number | null; specialPriceStart: string | null; specialPriceEnd: string | null }

const PRICE_COLUMNS = [{ key: "price" }, { key: "oldPrice", clearable: true }]

export function ProductPricesPage() {
  const money = useMoney()
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const page = Number(params.get("page") ?? 1)
  const q = params.get("q") ?? ""
  const [now] = useState(() => Date.now())
  const goTo = (next: { q?: string; page?: number }) => {
    const merged = new URLSearchParams(params)
    if (next.q !== undefined) {
      if (next.q) merged.set("q", next.q)
      else merged.delete("q")
    }
    if ((next.page ?? 1) === 1) merged.delete("page")
    else merged.set("page", String(next.page))
    setParams(merged)
  }
  const [sort, setSort] = useUrlSort()
  const pageSize = usePageSize()
  const query = useQuery({
    queryKey: ["product-prices", page, pageSize, sort, q],
    queryFn: () => fetchGrid<PriceRow>("/api/product-prices/grid", { page, pageSize, sort, search: { Search: q || undefined } }),
    placeholderData: keepPreviousData,
  })
  const rows = query.data?.items ?? []
  const byId = new Map(rows.map((r) => [r.id, r]))
  const sheet = useSheet({
    rows: rows.map((r) => r.id),
    columns: PRICE_COLUMNS,
    initial: (id, column) => (column === "price" ? (byId.get(id)?.price ?? null) : (byId.get(id)?.oldPrice ?? null)),
  })
  const changed = changedRows(sheet)

  const save = useMutation({
    mutationFn: () =>
      api("/api/product-prices", {
        method: "PUT",
        json: [...changed].map(([id, e]) => ({ id, newPrice: e.price ?? null, newOldPrice: e.oldPrice ?? null, clearOldPrice: e.oldPrice === null })),
      }),
    onSuccess: async () => {
      toast.success(t("Updated the prices of {0} products", [changed.size]))
      queryClient.invalidateQueries({ queryKey: ["products"] })
      // The new prices first: dropping the edits before would show the old ones for a moment.
      await queryClient.invalidateQueries({ queryKey: ["product-prices"] })
      sheet.reset()
    },
  })

  const onSale = (r: PriceRow) =>
    r.specialPrice !== null && !!r.specialPriceStart && !!r.specialPriceEnd && new Date(r.specialPriceStart).getTime() < now && new Date(r.specialPriceEnd).getTime() > now

  return (
    <>
      <PageHeader
        title={t("Bulk price update")}
        description={t("Edit prices right in the table like in Excel, then save once. Changed cells are highlighted and kept when you go to another page.")}
        actions={
          <>
            {changed.size ? (
              <Button variant="outline" onClick={sheet.reset}>
                {t("Discard changes")}
              </Button>
            ) : null}
            <Button disabled={!changed.size || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? t("Saving…") : changed.size ? t("Save {0} products", [changed.size]) : t("Save prices")}
            </Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <SearchInput label={t("Find products")} placeholder={t("Name or SKU…")} value={q} onChange={(value) => goTo({ q: value })} />
        <SheetToolbar sheet={sheet}>
          <PercentButton
            label={t("Change by %")}
            description={t("Changes the price of the products shown on this page.")}
            initialPercent={10}
            onApply={(reprice) => sheet.change(rows.map((r) => ({ row: r.id, column: "price", value: reprice(sheet.value(r.id, "price") ?? r.price) })))}
          />
        </SheetToolbar>
      </div>
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <DataTable
            caption={t("Product prices")}
            sort={sort}
            onSortChange={setSort}
            rows={query.data?.items}
            isLoading={query.isLoading}
            getRowKey={(r) => r.id}
            empty={<EmptyState title={t("No products")} />}
            page={page}
            pageCount={query.data?.numberOfPages}
            total={query.data?.totalRecord}
            onPageChange={(next) => goTo({ page: next })}
            columns={[
              {
                key: "name",
                sortKey: "Name",
                header: t("Products"),
                cell: (r) => (
                  <div>
                    <Link to={`/products/${r.id}`} className="font-medium hover:underline">
                      {r.name}
                    </Link>
                    <div className="text-xs text-muted-foreground">{[r.sku ?? `#${r.id}`, onSale(r) ? t("on sale at {0}", [money(r.specialPrice)]) : null].filter(Boolean).join(" · ")}</div>
                  </div>
                ),
              },
              {
                key: "price",
                sortKey: "Price",
                header: t("Price"),
                className: "w-44 min-w-40",
                cell: (r) => <NumberInput {...sheet.cell(r.id, "price")} aria-label={t("Price of {0}", [r.name])} />,
              },
              {
                key: "oldPrice",
                sortKey: "OldPrice",
                header: t("Original price (struck through)"),
                className: "w-44 min-w-40",
                cell: (r) => <NumberInput {...sheet.cell(r.id, "oldPrice")} aria-label={t("Original price of {0}", [r.name])} />,
              },
            ]}
          />
          <SheetHint />
        </div>
      )}
    </>
  )
}

/* ---------- Product templates ---------- */

type Named = { id: number; name: string }
type Attr = { id: number; name: string; groupName: string }

export function ProductTemplateListPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const query = useQuery({ queryKey: ["product-templates"], queryFn: () => api<Named[]>("/api/product-templates") })
  const remove = useMutation({
    mutationFn: (tpl: Named) => api(`/api/product-templates/${tpl.id}`, { method: "DELETE" }),
    onSuccess: (_, tpl) => {
      toast.success(t("Deleted “{0}”", [tpl.name]))
      queryClient.invalidateQueries({ queryKey: ["product-templates"] })
    },
  })
  return (
    <>
      <PageHeader
        title={t("Product templates")}
        description={t("Attribute sets shared by one kind of product. Apply a template in the product form to add its attributes quickly.")}
        actions={
          <Can permission="catalog.attributes.manage"><Button render={<Link to="/product-templates/new" />}>
            <PlusIcon aria-hidden /> {t("Add template")}
          </Button></Can>
        }
      />
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Product templates")}
          rows={query.data}
          isLoading={query.isLoading}
          getRowKey={(tpl) => tpl.id}
          rowHref={(tpl) => `/product-templates/${tpl.id}`}
          empty={<EmptyState title={t("No templates yet")} action={<Can permission="catalog.attributes.manage"><Button render={<Link to="/product-templates/new" />}>{t("Add template")}</Button></Can>} />}
          columns={[
            { key: "name", sortValue: (tpl) => tpl.name, header: t("Template name"), cell: (tpl) => <span className="font-medium">{tpl.name}</span> },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-24 text-right",
              cell: (tpl) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={t("Edit {0}", [tpl.name])} onClick={() => navigate(`/product-templates/${tpl.id}`)}>
                    <PencilIcon />
                  </Button>
                  <ConfirmAction
                    trigger={
                      <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [tpl.name])} className="text-destructive hover:text-destructive">
                        <Trash2Icon />
                      </Button>
                    }
                    title={t("Delete “{0}”?", [tpl.name])}
                    description={t("Products that used the template keep their attributes.")}
                    confirmLabel={t("Delete")}
                    onConfirm={() => remove.mutateAsync(tpl)}
                  />
                </div>
              ),
            },
          ]}
        />
      )}
    </>
  )
}

export function ProductTemplateFormPage() {
  const { id } = useParams()
  const isNew = !id || id === "new"
  const { close } = useRouteDialog()
  const queryClient = useQueryClient()
  const detail = useQuery({ queryKey: ["product-templates", id], queryFn: () => api<{ id: number; name: string; attributes: Attr[] }>(`/api/product-templates/${id}`), enabled: !isNew })
  const attrs = useQuery({ queryKey: ["product-attributes"], queryFn: () => api<Attr[]>("/api/product-attributes") })
  const [name, setName] = useState("")
  const [selected, setSelected] = useState<Attr[]>([])
  const [adding, setAdding] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    if (detail.data) {
      setName(detail.data.name)
      setSelected(detail.data.attributes)
    }
  }, [detail.data])

  const save = useMutation({
    mutationFn: () => {
      const json = { id: isNew ? 0 : Number(id), name, attributes: selected.map((a) => ({ id: a.id })) }
      return isNew ? api("/api/product-templates", { method: "POST", json }) : api(`/api/product-templates/${id}`, { method: "PUT", json })
    },
    onSuccess: () => {
      toast.success(isNew ? t("Added the template “{0}”", [name]) : t("Saved the template “{0}”", [name]))
      queryClient.invalidateQueries({ queryKey: ["product-templates"] })
      close()
    },
  })
  if (!isNew && !detail.data) return <DialogLoading title={t("Edit product template")} error={detail.error} />
  const available = (attrs.data ?? []).filter((a) => !selected.some((s) => s.id === a.id))

  return (
    <DialogForm
      title={isNew ? t("Add product template") : name}
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return setError(t("Enter the template name."))
        save.mutate()
      }}
      submitting={save.isPending}
      submitLabel={isNew ? t("Add") : t("Save changes")}
    >
      <Section title={t("Template")}>
        <Field label={t("Template name")} htmlFor="tpl-name" required error={error}>
          <Input id="tpl-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t("Attributes in the template")}>
          <ItemGroup>
            {selected.map((a) => (
              <Item key={a.id} variant="outline" size="sm" role="listitem">
                <ItemContent>
                  <ItemTitle>{a.name}</ItemTitle>
                  <ItemDescription>{a.groupName}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button type="button" variant="ghost" size="icon-xs" aria-label={t("Remove {0}", [a.name])} onClick={() => setSelected(selected.filter((s) => s.id !== a.id))}>
                  <Trash2Icon />
                </Button>
                </ItemActions>
              </Item>
            ))}
            {selected.length === 0 ? <li className="text-sm text-muted-foreground">{t("No attributes yet.")}</li> : null}
          </ItemGroup>
          <div className="mt-2 flex gap-2">
            <SelectInput
              aria-label={t("Choose attribute")}
              className="w-64"
              value={adding}
              onValueChange={setAdding}
              placeholder={attrs.data?.length === 0 ? t("No attributes created yet") : t("— Choose an attribute —")}
              options={available.map((a) => ({ value: a.id, label: `${a.name} (${a.groupName})` }))}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!adding}
              onClick={() => {
                const a = available.find((x) => String(x.id) === adding)
                if (a) setSelected([...selected, a])
                setAdding("")
              }}
            >
              <PlusIcon aria-hidden /> {t("Add")}
            </Button>
          </div>
        </Field>
      </Section>
    </DialogForm>
  )
}
