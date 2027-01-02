import { useState, type FormEvent } from "react"
import { useIsFetching, useMutation, useQueryClient } from "@tanstack/react-query"
import { AlertCircleIcon, LogOutIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react"
import { CenteredCard } from "@/components/centered-card"
import { NumberInput } from "@/components/number-input"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { post } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { t } from "@/lib/i18n"
import { errorMessage } from "@/lib/problem"
import { useSession } from "@/lib/session"
import { CURRENT_SHIFT_KEY, type CurrentShift, type OpenShift } from "@/lib/shift"
import { signOut } from "@/lib/sign-out"

/** No shift of this cashier is open on the register: open one, or explain whose shift is still open. */
export function ShiftScreen({ current }: { current: CurrentShift }) {
  const cashier = useSession((s) => s.cashier)!
  const queryClient = useQueryClient()
  const checking = useIsFetching({ queryKey: CURRENT_SHIFT_KEY }) > 0
  const [openingCash, setOpeningCash] = useState<number | null>(null)
  const open = useMutation({
    mutationFn: (amount: number) => post<OpenShift>("shifts", { openingCash: amount }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CURRENT_SHIFT_KEY }),
  })

  const signOutButton = (
    <Button variant="ghost" size="sm" className="mx-auto text-muted-foreground" onClick={() => void signOut()}>
      <LogOutIcon data-icon="inline-start" />
      {t("Sign out ({0})", [cashier.fullName])}
    </Button>
  )

  if (current.shift && !current.isMine) {
    return (
      <CenteredCard title={t("Another cashier's shift is open")} description={`${cashier.register.code} · ${cashier.register.name}`} footer={signOutButton}>
        <Alert>
          <TriangleAlertIcon />
          <AlertTitle>{t("{0}'s shift opened at {1} is still open.", [current.shift.cashierName, formatDateTime(current.shift.openedOn)])}</AlertTitle>
          <AlertDescription>{t("A register has one open shift at a time. That cashier has to sign in here and close it, or a manager closes it in the back office (Point of sale > Shifts).")}</AlertDescription>
        </Alert>
        <Button className="mt-4 w-full" variant="outline" disabled={checking} onClick={() => void queryClient.invalidateQueries({ queryKey: CURRENT_SHIFT_KEY })}>
          {checking ? <Spinner data-icon="inline-start" /> : <RefreshCwIcon data-icon="inline-start" />}
          {t("Check again")}
        </Button>
      </CenteredCard>
    )
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (openingCash !== null) open.mutate(openingCash)
  }

  return (
    <CenteredCard title={t("Open shift")} description={t("Hello {0}. Count the cash in the drawer, then open a shift on register {1}.", [cashier.fullName, `${cashier.register.code} · ${cashier.register.name}`])} footer={signOutButton}>
      <form onSubmit={submit}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="opening-cash">{t("Opening cash")}</FieldLabel>
            <NumberInput id="opening-cash" money value={openingCash} onValueChange={setOpeningCash} autoFocus required />
            <FieldDescription>{t("Change already in the drawer when the shift starts.")}</FieldDescription>
          </Field>
          {open.error && (
            <Alert variant="destructive">
              <AlertCircleIcon />
              <AlertDescription>{errorMessage(open.error)}</AlertDescription>
            </Alert>
          )}
          <Button type="submit" size="lg" disabled={open.isPending || openingCash === null || openingCash < 0}>
            {open.isPending && <Spinner data-icon="inline-start" />}
            {t("Open shift")}
          </Button>
        </FieldGroup>
      </form>
    </CenteredCard>
  )
}
