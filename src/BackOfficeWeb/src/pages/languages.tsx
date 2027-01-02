import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { LanguagesIcon, PlusIcon, StarIcon, Trash2Icon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { Link } from "react-router"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { ConfirmAction } from "@/components/confirm"
import { DataTable } from "@/components/data-table"
import { EmptyState, ErrorState, Field, PageHeader } from "@/components/common"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@/components/ui/combobox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { dialogHeaderBar } from "@/lib/dialog"
import { locale, t } from "@/lib/i18n"

export type Language = {
  id: string
  name: string
  nativeName: string
  isEnabled: boolean
  isDefault: boolean
  isSource: boolean
  urlPrefix: string | null
  translatedStrings: number
  totalStrings: number
  translatedContent: number
}

type AvailableCulture = { id: string; name: string; englishName: string }

const cultureLabel = (c: AvailableCulture) => `${c.name} · ${c.englishName} (${c.id})`

function AddLanguageDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient()
  const available = useQuery({ queryKey: ["languages", "available"], queryFn: () => api<AvailableCulture[]>("/api/languages/available"), enabled: open })
  const [culture, setCulture] = useState<AvailableCulture | null>(null)
  const [name, setName] = useState("")
  const [error, setError] = useState<string>()

  const add = useMutation({
    mutationFn: () => api("/api/languages", { method: "POST", json: { id: culture?.id, name: name.trim() || culture?.name } }),
    onSuccess: () => {
      toast.success(t("Added {0}", [name.trim() || culture?.name]))
      queryClient.invalidateQueries({ queryKey: ["languages"] })
      queryClient.invalidateQueries({ queryKey: ["cultures"] })
      onOpenChange(false)
      setCulture(null)
      setName("")
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!culture) {
      setError(t("Choose a language."))
      return
    }
    setError(undefined)
    add.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader className={dialogHeaderBar}>
            <DialogTitle>{t("Add language")}</DialogTitle>
            <DialogDescription>{t("The new language is turned on right away, gets its own URLs in the store (for example /en/) and appears in the language switcher.")}</DialogDescription>
          </DialogHeader>
          <Field label={t("Language")} htmlFor="language-culture" required error={error}>
            <Combobox
              items={available.data ?? []}
              value={culture}
              onValueChange={(next: AvailableCulture | null) => {
                setCulture(next)
                if (next) setName(next.name)
              }}
              itemToStringLabel={cultureLabel}
              isItemEqualToValue={(a: AvailableCulture, b: AvailableCulture) => a.id === b.id}
            >
              <ComboboxInput id="language-culture" placeholder={available.isLoading ? t("Loading…") : t("Type a name or code, e.g. English, en-US…")} />
              <ComboboxContent>
                <ComboboxEmpty>{t("No matching languages.")}</ComboboxEmpty>
                <ComboboxList>
                  {(item: AvailableCulture) => (
                    <ComboboxItem key={item.id} value={item}>
                      {cultureLabel(item)}
                    </ComboboxItem>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
          </Field>
          <Field label={t("Display name")} htmlFor="language-name" hint={t("The name customers see in the language switcher.")}>
            <Input id="language-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("Cancel")}
            </Button>
            <Button type="submit" disabled={add.isPending}>
              {add.isPending ? t("Adding…") : t("Add language")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function LanguagesPage() {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ["languages"], queryFn: () => api<Language[]>("/api/languages") })
  const [adding, setAdding] = useState(false)
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["languages"] })
    queryClient.invalidateQueries({ queryKey: ["cultures"] })
  }

  const toggle = useMutation({
    mutationFn: (l: Language) => api(`/api/languages/${l.id}`, { method: "PUT", json: { name: l.name, isEnabled: !l.isEnabled } }),
    onSuccess: (_, l) => {
      toast.success(l.isEnabled ? t("Turned off {0}", [l.name]) : t("Turned on {0}", [l.name]))
      refresh()
    },
  })
  const makeDefault = useMutation({
    mutationFn: (l: Language) => api(`/api/languages/${l.id}/default`, { method: "POST" }),
    onSuccess: (_, l) => {
      toast.success(t("{0} is the default language", [l.name]))
      refresh()
    },
  })
  const remove = useMutation({
    mutationFn: (l: Language) => api(`/api/languages/${l.id}`, { method: "DELETE" }),
    onSuccess: (_, l) => {
      toast.success(t("Deleted {0}", [l.name]))
      refresh()
    },
  })

  return (
    <>
      <PageHeader
        title={t("Language")}
        description={t("The default language is the language of the original content (product names, pages…) and its URLs have no language code. Every other language has its own URLs, such as /en/. Changes apply immediately, no restart needed.")}
        actions={
          <Button onClick={() => setAdding(true)}>
            <PlusIcon aria-hidden /> {t("Add language")}
          </Button>
        }
      />
      {query.error ? (
        <ErrorState error={query.error} />
      ) : (
        <DataTable
          caption={t("Store languages")}
          rows={query.data}
          isLoading={query.isLoading}
          getRowKey={(l) => l.id}
          empty={<EmptyState title={t("No languages")} />}
          columns={[
            {
              key: "name",
              header: t("Language"),
              sortValue: (l) => l.name,
              cell: (l) => (
                <div className="grid gap-0.5">
                  <span className="flex items-center gap-2 font-medium">
                    {l.name}
                    {l.isDefault ? <Badge>{t("Default")}</Badge> : null}
                    {l.isSource ? <Badge variant="outline">{t("Source language of the code")}</Badge> : null}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {l.nativeName} · {l.id}
                  </span>
                </div>
              ),
            },
            { key: "url", header: t("Address"), className: "font-mono text-sm", cell: (l) => (l.isDefault ? "/" : (l.urlPrefix ?? "—")) },
            {
              key: "strings",
              header: t("UI strings"),
              sortValue: (l) => (l.totalStrings ? l.translatedStrings / l.totalStrings : 0),
              cell: (l) => (
                <Link className="tabular-nums hover:underline" to={`/localization?culture=${encodeURIComponent(l.id)}`}>
                  {l.translatedStrings.toLocaleString(locale)} / {l.totalStrings.toLocaleString(locale)}
                </Link>
              ),
            },
            {
              key: "content",
              header: t("Translated content"),
              className: "tabular-nums",
              sortValue: (l) => l.translatedContent,
              cell: (l) => (l.isDefault ? <span className="text-muted-foreground">{t("Original content")}</span> : l.translatedContent.toLocaleString(locale)),
            },
            {
              key: "enabled",
              header: t("On"),
              sortValue: (l) => l.isEnabled,
              cell: (l) => (
                <Switch
                  aria-label={`${l.isEnabled ? t("Off") : t("On")} ${l.name}`}
                  checked={l.isEnabled}
                  disabled={l.isDefault || toggle.isPending}
                  onCheckedChange={() => toggle.mutate(l)}
                />
              ),
            },
            {
              key: "actions",
              header: <span className="sr-only">{t("Actions")}</span>,
              className: "w-px whitespace-nowrap text-right",
              cell: (l) => (
                <div className="flex justify-end gap-1">
                  {!l.isDefault ? (
                    <ConfirmAction
                      trigger={
                        <Button variant="ghost" size="sm" disabled={!l.isEnabled}>
                          <StarIcon aria-hidden /> {t("Set as default")}
                        </Button>
                      }
                      title={t("Make {0} the default language?", [l.name])}
                      description={t("The default language is the language the store's original content (product names, categories, pages…) is written in, and its URLs have no language code. Only change it if your original content is written in this language.")}
                      confirmLabel={t("Set as default")}
                      onConfirm={() => makeDefault.mutateAsync(l)}
                    />
                  ) : null}
                  <Button variant="ghost" size="icon-sm" render={<Link to={`/localization?culture=${encodeURIComponent(l.id)}`} />} aria-label={t("Translate the UI into {0}", [l.name])}>
                    <LanguagesIcon />
                  </Button>
                  {!l.isDefault && !l.isSource ? (
                    <ConfirmAction
                      trigger={
                        <Button variant="ghost" size="icon-sm" aria-label={t("Delete {0}", [l.name])}>
                          <Trash2Icon />
                        </Button>
                      }
                      title={t("Delete {0}?", [l.name])}
                      description={t("All UI translations ({0}) and content translations ({1}) of this language are deleted too. To hide it for now, turn the language off instead.", [l.translatedStrings, l.translatedContent])}
                      confirmLabel={t("Delete language")}
                      onConfirm={() => remove.mutateAsync(l)}
                    />
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      )}
      <AddLanguageDialog open={adding} onOpenChange={setAdding} />
    </>
  )
}
