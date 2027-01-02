import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeftIcon, SearchIcon, UserRoundPlusIcon } from "lucide-react"
import { useEffect, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { api, fetchGrid } from "@/lib/api"
import { DataTable, type Column } from "@/components/data-table"
import { EmptyState, Field } from "@/components/common"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { dialogBody, dialogHeaderBar } from "@/lib/dialog"
import { useCan } from "@/lib/session"
import { usePageSize } from "@/lib/ui-store"
import { t } from "@/lib/i18n"

export type PickedCustomer = { id: number; fullName: string; email: string | null; phoneNumber: string | null }

type NewCustomer = { fullName: string; phoneNumber: string; email: string }

/** Role "customer": registered customers, without the guest accounts made for carts. */
const REGISTERED = 2

/** What was searched for and not found is most likely the new customer's phone, email or name. */
function startFrom(term: string): NewCustomer {
  const text = term.trim()
  const isEmail = text.includes("@")
  const isPhone = !isEmail && /^[\d\s.()+-]{4,}$/.test(text)
  return { fullName: isEmail || isPhone ? "" : text, phoneNumber: isPhone ? text : "", email: isEmail ? text : "" }
}

/** Search dialog for picking the customer of an order; a new customer is added in the same dialog. */
export function CustomerPickerDialog({ open, onOpenChange, onPick }: { open: boolean; onOpenChange: (open: boolean) => void; onPick: (customer: PickedCustomer) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100svh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-3xl">
        {/* Mounted while open only, so every opening starts from an empty search. */}
        <PickerContent onPick={onPick} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function PickerContent({ onPick, onClose }: { onPick: (customer: PickedCustomer) => void; onClose: () => void }) {
  const canList = useCan()("customers.view")
  const pageSize = usePageSize()
  const [term, setTerm] = useState("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(term.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(timer)
  }, [term])

  const query = useQuery({
    queryKey: ["customer-picker", canList, search, page, pageSize],
    queryFn: async () => {
      if (canList) {
        return fetchGrid<PickedCustomer>("/api/customers/grid", {
          page,
          pageSize,
          sort: { predicate: "FullName", reverse: false },
          search: { Search: search || undefined, RoleId: REGISTERED },
        })
      }
      // Staff who make orders but may not open the customer list: the first matches of a search.
      const items = await api<PickedCustomer[]>(`/api/customers/quick-search/?search=${encodeURIComponent(search)}`)
      return { items, totalRecord: undefined, numberOfPages: undefined }
    },
    enabled: canList || search.length > 1,
    placeholderData: keepPreviousData,
  })

  if (creating) return <NewCustomerForm start={startFrom(term)} onBack={() => setCreating(false)} onCreated={onPick} />

  const columns: Column<PickedCustomer>[] = [
    {
      key: "name",
      header: t("Full name"),
      cell: (row) => (
        <button type="button" className="text-left font-medium" onClick={() => onPick(row)}>
          {row.fullName}
        </button>
      ),
    },
    { key: "phone", header: t("Phone"), className: "tabular-nums", cell: (row) => row.phoneNumber || "—" },
    { key: "email", header: "Email", className: "text-muted-foreground", cell: (row) => row.email || "—" },
  ]
  const waiting = !canList && search.length < 2

  return (
    <>
      <DialogHeader className={dialogHeaderBar}>
        <DialogTitle>{t("Choose customer")}</DialogTitle>
        <DialogDescription>{t("Click a customer to choose them. If they are not in the list, create them right here.")}</DialogDescription>
      </DialogHeader>
      <div className={`${dialogBody} grid grid-cols-1 content-start gap-3`}>
        <InputGroup>
          <InputGroupInput autoFocus aria-label={t("Find a customer")} placeholder={t("Name, email or phone number…")} value={term} onChange={(e) => setTerm(e.target.value)} />
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
        </InputGroup>
        {waiting ? null : (
          <DataTable
            caption={t("Customer search results")}
            columns={columns}
            rows={query.data?.items}
            isLoading={query.isLoading}
            getRowKey={(row) => row.id}
            onRowClick={onPick}
            empty={
              <EmptyState
                title={t("Customer not found.")}
                action={
                  <Button type="button" variant="outline" size="sm" onClick={() => setCreating(true)}>
                    <UserRoundPlusIcon aria-hidden /> {t("New customer")}
                  </Button>
                }
              />
            }
            page={page}
            pageCount={query.data?.numberOfPages}
            total={query.data?.totalRecord}
            onPageChange={setPage}
          />
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" className="sm:mr-auto" onClick={() => setCreating(true)}>
          <UserRoundPlusIcon aria-hidden /> {t("New customer")}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("Cancel")}
        </Button>
      </DialogFooter>
    </>
  )
}

function NewCustomerForm({ start, onBack, onCreated }: { start: NewCustomer; onBack: () => void; onCreated: (customer: PickedCustomer) => void }) {
  const queryClient = useQueryClient()
  const [form, setForm] = useState(start)
  const [errors, setErrors] = useState<{ fullName?: string; phoneNumber?: string }>({})
  const set = (patch: Partial<NewCustomer>) => setForm((f) => ({ ...f, ...patch }))

  const create = useMutation({
    mutationFn: () => api<PickedCustomer>("/api/customers/quick", { method: "POST", json: form }),
    onSuccess: (customer) => {
      toast.success(t("Customer {0} created", [customer.fullName]))
      queryClient.invalidateQueries({ queryKey: ["users"] })
      queryClient.invalidateQueries({ queryKey: ["customer-picker"] })
      onCreated(customer)
    },
    meta: { silent: true },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    // React passes events of a dialog on to the form it was opened from: this must not submit the order.
    event.stopPropagation()
    const next = {
      fullName: form.fullName.trim() ? undefined : t("Enter the customer's full name."),
      phoneNumber: form.phoneNumber.trim() ? undefined : t("Enter a phone number."),
    }
    setErrors(next)
    if (!next.fullName && !next.phoneNumber) create.mutate()
  }

  return (
    <form onSubmit={submit} noValidate className="contents">
      <DialogHeader className={dialogHeaderBar}>
        <DialogTitle>{t("New customer")}</DialogTitle>
        <DialogDescription>{t("Only a name and a phone number are needed. With an email, the customer can sign in after setting a password through “Forgot password”.")}</DialogDescription>
      </DialogHeader>
      <div className={`${dialogBody} grid grid-cols-1 content-start gap-4`}>
        {create.error ? (
          <Alert variant="destructive">
            <AlertDescription>{create.error.message}</AlertDescription>
          </Alert>
        ) : null}
        <Field label={t("Full name")} htmlFor="new-customer-name" required error={errors.fullName}>
          <Input id="new-customer-name" autoFocus={!start.fullName} autoComplete="off" value={form.fullName} onChange={(e) => set({ fullName: e.target.value })} />
        </Field>
        <Field label={t("Phone number")} htmlFor="new-customer-phone" required error={errors.phoneNumber}>
          <Input id="new-customer-phone" type="tel" autoFocus={!!start.fullName} autoComplete="off" value={form.phoneNumber} onChange={(e) => set({ phoneNumber: e.target.value })} />
        </Field>
        <Field label="Email" htmlFor="new-customer-email">
          <Input id="new-customer-email" type="email" autoComplete="off" placeholder={t("Optional")} value={form.email} onChange={(e) => set({ email: e.target.value })} />
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" className="sm:mr-auto" onClick={onBack}>
          <ArrowLeftIcon aria-hidden /> {t("Back")}
        </Button>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? t("Creating…") : t("Create and select")}
        </Button>
      </DialogFooter>
    </form>
  )
}
