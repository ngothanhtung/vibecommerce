import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState, type FormEvent, type ReactNode } from "react"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { Field, SelectInput } from "@/components/common"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { dialogBody, dialogHeaderBar } from "@/lib/dialog"
import { t } from "@/lib/i18n"

/* Small dialogs that add a missing option or attribute without leaving the product form. */

type Named = { id: number; name: string }
export type AttributeRow = Named & { groupName: string }

type DialogProps<T> = { open: boolean; onOpenChange: (open: boolean) => void; onCreated: (created: T) => void }

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The create endpoints answer without a body: the new row is the latest one with that name in the reloaded list. */
function newest<T extends Named>(rows: T[], name: string): T {
  const found = rows.filter((row) => sameName(row.name, name)).sort((a, b) => b.id - a.id)[0]
  if (!found) throw new Error(t("The new item was saved but could not be loaded. Reload the page."))
  return found
}

/** Base UI mounts the content while open only, so every opening starts from an empty form. */
function QuickDialog({ open, onOpenChange, children }: { open: boolean; onOpenChange: (open: boolean) => void; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-lg">{children}</DialogContent>
    </Dialog>
  )
}

function QuickForm({
  title,
  description,
  error,
  pending,
  onSubmit,
  onClose,
  children,
}: {
  title: string
  description: string
  error: Error | null
  pending: boolean
  onSubmit: () => void
  onClose: () => void
  children: ReactNode
}) {
  const submit = (event: FormEvent) => {
    event.preventDefault()
    // React passes events of a dialog on to the form it was opened from: this must not save the product.
    event.stopPropagation()
    if (!pending) onSubmit()
  }

  return (
    <form onSubmit={submit} noValidate className="contents">
      <DialogHeader className={dialogHeaderBar}>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <div className={`${dialogBody} grid grid-cols-1 content-start gap-4`}>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        ) : null}
        {children}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("Cancel")}
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? t("Creating…") : t("Create and add")}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function NewOptionDialog({ open, onOpenChange, onCreated }: DialogProps<Named>) {
  return (
    <QuickDialog open={open} onOpenChange={onOpenChange}>
      <NewOptionForm onClose={() => onOpenChange(false)} onCreated={onCreated} />
    </QuickDialog>
  )
}

function NewOptionForm({ onClose, onCreated }: { onClose: () => void; onCreated: (created: Named) => void }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState("")
  const [error, setError] = useState<string>()
  const load = () => queryClient.fetchQuery({ queryKey: ["product-options"], queryFn: () => api<Named[]>("/api/product-options"), staleTime: 0 })

  const create = useMutation({
    mutationFn: async () => {
      if ((await load()).some((o) => sameName(o.name, name))) throw new Error(t("“{0}” already exists. Choose it from the list.", [name.trim()]))
      await api("/api/product-options", { method: "POST", json: { name: name.trim() } })
      return newest(await load(), name)
    },
    onSuccess: (option) => {
      // Choices other forms loaded (resource.tsx, e.g. the groups of an attribute).
      queryClient.invalidateQueries({ queryKey: ["options"] })
      toast.success(t("Created “{0}”", [option.name]))
      onCreated(option)
      onClose()
    },
    meta: { silent: true },
  })

  const submit = () => {
    const missing = name.trim() ? undefined : t("Enter the option name.")
    setError(missing)
    if (!missing) create.mutate()
  }

  return (
    <QuickForm
      title={t("New option")}
      description={t("Variation types such as Size or Color. The values are entered in each product.")}
      error={create.error}
      pending={create.isPending}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field label={t("Option name")} htmlFor="new-option-name" required error={error}>
        <Input id="new-option-name" autoFocus autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
    </QuickForm>
  )
}

export function NewAttributeDialog({ open, onOpenChange, onCreated }: DialogProps<AttributeRow>) {
  return (
    <QuickDialog open={open} onOpenChange={onOpenChange}>
      <NewAttributeForm onClose={() => onOpenChange(false)} onCreated={onCreated} />
    </QuickDialog>
  )
}

const NEW_GROUP = "new"

function NewAttributeForm({ onClose, onCreated }: { onClose: () => void; onCreated: (created: AttributeRow) => void }) {
  const queryClient = useQueryClient()
  const loadGroups = () => api<Named[]>("/api/product-attribute-groups")
  const groups = useQuery({ queryKey: ["product-attribute-groups"], queryFn: loadGroups })
  const [name, setName] = useState("")
  const [picked, setPicked] = useState("")
  const [groupName, setGroupName] = useState("")
  const [errors, setErrors] = useState<{ name?: string; group?: string; groupName?: string }>({})
  // A store without groups starts with its first one.
  const group = picked || (groups.data?.length === 0 ? NEW_GROUP : "")
  const load = () => queryClient.fetchQuery({ queryKey: ["product-attributes"], queryFn: () => api<AttributeRow[]>("/api/product-attributes"), staleTime: 0 })
  const reloadGroups = () => queryClient.fetchQuery({ queryKey: ["product-attribute-groups"], queryFn: loadGroups, staleTime: 0 })

  /** The picked group; a typed one is created, unless a group of that name exists (also after a failed first try). */
  const resolveGroup = async (): Promise<Named> => {
    const rows = await reloadGroups()
    if (group !== NEW_GROUP) {
      const row = rows.find((g) => String(g.id) === group)
      if (!row) throw new Error(t("This group no longer exists. Choose another one."))
      return row
    }
    const existing = rows.find((g) => sameName(g.name, groupName))
    if (existing) return existing
    await api("/api/product-attribute-groups", { method: "POST", json: { name: groupName.trim() } })
    return newest(await reloadGroups(), groupName)
  }

  const create = useMutation({
    mutationFn: async () => {
      const target = await resolveGroup()
      const inGroup = (rows: AttributeRow[]) => rows.filter((a) => a.groupName === target.name)
      if (inGroup(await load()).some((a) => sameName(a.name, name))) throw new Error(t("“{0}” already exists. Choose it from the list.", [name.trim()]))
      await api("/api/product-attributes", { method: "POST", json: { name: name.trim(), groupId: target.id } })
      return newest(inGroup(await load()), name)
    },
    onSuccess: (attribute) => {
      // Choices other forms loaded (resource.tsx, e.g. the groups of an attribute).
      queryClient.invalidateQueries({ queryKey: ["options"] })
      toast.success(t("Created “{0}”", [attribute.name]))
      onCreated(attribute)
      onClose()
    },
    meta: { silent: true },
  })

  const submit = () => {
    const next = {
      name: name.trim() ? undefined : t("Enter the attribute name."),
      group: group ? undefined : t("Choose a group."),
      groupName: group !== NEW_GROUP || groupName.trim() ? undefined : t("Enter the group name."),
    }
    setErrors(next)
    if (!next.name && !next.group && !next.groupName) create.mutate()
  }

  return (
    <QuickForm
      title={t("New attribute")}
      description={t("Specifications that can be assigned to products, e.g. Origin, Material.")}
      error={create.error ?? groups.error}
      pending={create.isPending}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field label={t("Attribute name")} htmlFor="new-attribute-name" required error={errors.name}>
        <Input id="new-attribute-name" autoFocus autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={t("Group")} htmlFor="new-attribute-group" required error={errors.group}>
        <SelectInput
          id="new-attribute-group"
          className="w-full"
          value={group}
          onValueChange={setPicked}
          placeholder={t("— Choose —")}
          options={[...(groups.data ?? []).map((g) => ({ value: g.id, label: g.name })), { value: NEW_GROUP, label: t("New group…") }]}
        />
      </Field>
      {group === NEW_GROUP ? (
        <Field label={t("Group name")} htmlFor="new-attribute-group-name" required error={errors.groupName}>
          <Input id="new-attribute-group-name" autoComplete="off" value={groupName} onChange={(e) => setGroupName(e.target.value)} />
        </Field>
      ) : null}
    </QuickForm>
  )
}
