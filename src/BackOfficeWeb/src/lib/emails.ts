import { useNavigate } from "react-router"
import { toast } from "sonner"
import { t } from "@/lib/i18n"
import { useCan } from "@/lib/session"
import type { StatusTone } from "@/components/status"

/* Words of the email queue (api/email-jobs, api/email-settings/sending), shared by its log, its settings and the account pages. */

/** Names of EmailTypes on the server. */
export const EMAIL_TYPE: Record<string, string> = {
  ORDER_PLACED: t("Order confirmation"),
  PAYMENT_SUCCEEDED: t("Payment received"),
  ORDER_CANCELED: t("Order canceled"),
  SHIPMENT_DISPATCHED: t("Parcel on its way"),
  REFUND_SUCCEEDED: t("Money refunded"),
  ACCOUNT_INVITATION: t("Account invitation"),
  PASSWORD_RESET: t("Password reset"),
  GIFT_CARD: t("Gift card code"),
  RETURN_REQUEST: t("Return request"),
  AFFILIATE_APPROVED: t("Affiliate approved"),
  AFFILIATE_REJECTED: t("Affiliate declined"),
  AFFILIATE_PAYOUT_PAID: t("Affiliate payout paid"),
  AFFILIATE_PAYOUT_REJECTED: t("Affiliate payout declined"),
  AFFILIATE_TIER_UPGRADED: t("Affiliate tier upgrade"),
  BACK_IN_STOCK: t("Back in stock notice"),
  STOCK_ALERT: t("Daily stock alert"),
  WISHLIST_SHARE: t("Shared wish list"),
}
export const emailType = (type: string) => EMAIL_TYPE[type] ?? type

/** EmailJobStatus on the server. */
export const EMAIL_STATUS: Record<number, { label: string; tone: StatusTone }> = {
  10: { label: t("Waiting to be sent"), tone: "amber" },
  20: { label: t("Will be retried"), tone: "amber" },
  30: { label: t("Being prepared"), tone: "blue" },
  40: { label: t("Sending"), tone: "blue" },
  50: { label: t("Taken by the mail server"), tone: "green" },
  60: { label: t("Not sent"), tone: "red" },
  70: { label: t("Result unknown"), tone: "red" },
  80: { label: t("No longer needed"), tone: "grey" },
  90: { label: t("Canceled"), tone: "grey" },
}
export const emailStatus = (status: number) => EMAIL_STATUS[status] ?? { label: String(status), tone: "grey" as const }

export const EMAIL_LANE: Record<number, string> = { 10: t("Urgent"), 20: t("Normal") }

const ERROR: Record<string, string> = {
  expired: t("It was not sent in time."),
  "worker-lost": t("The back office stopped while the email was being sent."),
  "transport-error": t("An unexpected error happened while the email was being sent."),
  "template-failed": t("The email could not be written."),
  "recipient-invalid": t("The address is not valid."),
  "smtp-authentication": t("The mail server refused the user name or password."),
  "smtp-connection": t("The mail server could not be reached."),
  "smtp-connection-lost": t("The connection was lost before the mail server answered."),
  "smtp-timeout": t("The mail server did not answer in time."),
  "smtp-tls": t("No secure connection to the mail server was possible."),
  "account-closed": t("The account was locked or deleted in the meantime."),
  "address-changed": t("The address was changed in the meantime."),
  "invitation-accepted": t("The account already has a password."),
  "gift-card-inactive": t("The gift card is not active."),
}
/** A sentence for every code; "smtp-550" is an answer of the mail server: 4xx = not now, 5xx = no. */
export const emailError = (code: string) => {
  const [, answer] = /^smtp-(\d{3})$/.exec(code) ?? []
  if (!answer) return ERROR[code] ?? code
  return answer.startsWith("5") ? t("The mail server refused the email (code {0}).", [answer]) : t("The mail server asked to try again later (code {0}).", [answer])
}

/** Says that an account email was queued (with a link to the email log) or, while its type is not in the queue, sent. */
export function useAccountEmailToast() {
  const can = useCan()
  const navigate = useNavigate()
  return (jobId: number | null | undefined, messages: { queued: string; sent: string }) => {
    if (!jobId) toast.success(messages.sent)
    else toast.success(messages.queued, can("mail.view") ? { action: { label: t("View"), onClick: () => navigate(`/email-jobs/${jobId}`) } } : undefined)
  }
}
