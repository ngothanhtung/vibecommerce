import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { FlagDot } from "@/components/status"
import { LanguagesIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { Link } from "react-router"
import { useState, type FormEvent } from "react"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { slugify } from "@/lib/format"
import { ConfirmAction } from "@/components/confirm"
import { DataTable } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader, SwitchField } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { dialogHeaderBar } from "@/lib/dialog"
import { t } from "@/lib/i18n"

type Brand = { id: number; name: string; slug: string; isPublished: boolean }

function BrandDialog({ brand, open, onOpenChange }: { brand: Brand | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(brand?.name ?? "")
  const [slug, setSlug] = useState(brand?.slug ?? "")
  const [slugTouched, setSlugTouched] = useState(!!brand)
  const [isPublished, setIsPublished] = useState(brand?.isPublished ?? true)
  const [error, setError] = useState<string>()

  const save = useMutation({
    mutationFn: () => {
      const json = { name, slug, isPublished }
      return brand ? api(`/api/brands/${brand.id}`, { method: "PUT", json }) : api("/api/brands", { method: "POST", json })
    },
    onSuccess: () => {
      toast.success(brand ? t("Saved “{0}”", [name]) : t("Added “{0}”", [name]))
      queryClient.invalidateQueries({ queryKey: ["brands"] })
      onOpenChange(false)
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim() || !slug.trim()) {
      setError(t("Enter the name and the slug."))
      return
    }
    save.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader className={dialogHeaderBar}>
            <DialogTitle>{brand ? t("Edit brand") : t("Add brands")}</DialogTitle>
            <DialogDescription>{t("Customers can filter products by brand on category pages.")}</DialogDescription>
          </DialogHeader>
          <Field label={t("Name")} htmlFor="brand-name" required error={error && !name.trim() ? error : undefined}>
            <Input
              id="brand-name"
              value={name}
              autoFocus
              onChange={(e) => {
                setName(e.target.value)
                if (!slugTouched) setSlug(slugify(e.target.value))
              }}
            />
          </Field>
          <Field label={t("Slug")} htmlFor="brand-slug" required error={error && !slug.trim() ? error : undefined} hint={`/${slug || "…"}`}>
            <Input
              id="brand-slug"
              value={slug}
              onChange={(e) => {
                setSlugTouched(true)
                setSlug(e.target.value)
              }}
            />
          </Field>
          <SwitchField id="brand-published" label={t("Visible in the store")} checked={isPublished} onCheckedChange={setIsPublished} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("Cancel")}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? t("Saving…") : brand ? t("Save changes") : t("Add")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function BrandsPage() {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ["brands"], queryFn: () => api<Brand[]>("/api/brands") })
  const [editing, setEditing] = useState<Brand | null>(null)
  const [open, setOpen] = useState(false)

  const remove = useMutation({
    mutationFn: (b: Brand) => api(`/api/brands/${b.id}`, { method: "DELETE" }),
    onSuccess: (_, b) => {
      toast.success(t("Deleted “{0}”", [b.name]))
      queryClient.invalidateQueries({ queryKey: ["brands"] })
    },
  })

  const openDialog = (brand: Brand | null) => {
    setEditing(brand)
    setOpen(true)
  }

  return (
    <>
      <PageHeader
        title={t("Brands")}
        description={t("Product brands, used as filters in the store.")}
        actions={
          <Button onClick={() => openDialog(null)}>
            <PlusIcon aria-hidden /> {t("Add new")}
          </Button>
        }
      />
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Brand list")}
          rows={query.data}
          isLoading={query.isLoading}
          getRowKey={(b) => b.id}
          empty={<EmptyState title={t("No brands yet")} action={<Button onClick={() => openDialog(null)}>{t("Add new")}</Button>} />}
          columns={[
            { key: "name", sortValue: (b) => b.name, header: t("Name"), cell: (b) => <span className="font-medium">{b.name}</span> },
            { key: "slug", sortValue: (b) => b.slug, header: t("Slug"), className: "text-muted-foreground", cell: (b) => `/${b.slug}` },
            { key: "status", sortValue: (b) => b.isPublished, header: t("Status"), cell: (b) => <FlagDot on={b.isPublished} onLabel={t("Visible")} offLabel={t("Hidden")} /> },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-px whitespace-nowrap text-right",
              cell: (b) => (
                <div className="flex justify-end gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label={t("Edit {0}", [b.name])} onClick={() => openDialog(b)}>
                    <PencilIcon />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label={t("Translate {0}", [b.name])} render={<Link to={`/translations/brand/${b.id}`} />}>
                    <LanguagesIcon />
                  </Button>
                  <ConfirmAction
                    trigger={
                      <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [b.name])} className="text-destructive hover:text-destructive">
                        <Trash2Icon />
                      </Button>
                    }
                    title={t("Delete “{0}”?", [b.name])}
                    description={t("Products of this brand will no longer have a brand.")}
                    confirmLabel={t("Delete")}
                    onConfirm={() => remove.mutateAsync(b)}
                  />
                </div>
              ),
            },
          ]}
        />
      )}
      {open ? <BrandDialog key={editing?.id ?? "new"} brand={editing} open={open} onOpenChange={setOpen} /> : null}
    </>
  )
}
