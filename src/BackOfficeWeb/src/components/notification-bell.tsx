import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { BanknoteXIcon, BellIcon, MailWarningIcon, MessagesSquareIcon, PackageXIcon, ShoppingBagIcon, TruckIcon, Undo2Icon, WebhookIcon, type LucideIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Link, useNavigate } from "react-router"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { api } from "@/lib/api"
import { formatDateTime, timeAgo, useMoney } from "@/lib/format"
import { t } from "@/lib/i18n"
import { SHIPMENT_STATUS } from "@/lib/labels"

/* The bell: what happened in the store that someone should look at (GET api/notifications, by permission of the staff member). */

type Data = {
  customer?: string | null
  total?: number
  number?: string
  product?: string
  quantity?: number
  orderId?: number
  status?: number
  reason?: string | null
  sku?: string | null
  /** Null = the store as a whole. */
  warehouse?: string | null
  left?: number
  name?: string
  event?: string
  responseStatus?: number | null
  problem?: string
  count?: number
}
type Notification = { id: number; kind: string; entityId: number; data: Data | null; createdOn: string; isNew: boolean }
type NotificationList = { items: Notification[]; unseenCount: number }

const QUERY_KEY = ["notifications"]
const POLL_MS = 30_000
/** Longer than "saved" messages: nobody was waiting for this one. */
const TOAST_MS = 10_000

/** EmailProblem on the server. */
const EMAIL_PROBLEM: Record<string, string> = {
  UnknownResult: t("Emails whose result is unknown have to be settled"),
  NotConfigured: t("Emails are waiting: no mail server is set up"),
  NotAuthenticated: t("Emails are waiting: the mail server refused the user name or password"),
  CriticalLate: t("Password resets or invitations have been waiting for more than 5 minutes"),
}

type Line = { icon: LucideIcon; title: string; detail: string; to: string }

function describe(n: Notification, money: (value: number) => string): Line | null {
  const d = n.data ?? {}
  const join = (...parts: (string | number | null | undefined)[]) => parts.filter((x) => x !== null && x !== undefined && x !== "").join(" · ")
  switch (n.kind) {
    case "new-order":
      return { icon: ShoppingBagIcon, title: t("New order #{0}", [n.entityId]), detail: join(d.customer, d.total === undefined ? null : money(d.total)), to: `/orders/${n.entityId}` }
    case "return-request":
      return { icon: Undo2Icon, title: t("Return request #{0}", [d.number ?? n.entityId]), detail: join(`${d.product} × ${d.quantity}`, t("Order #{0}", [d.orderId])), to: `/return-requests/${n.entityId}` }
    case "shipment-problem":
      return { icon: TruckIcon, title: t("Shipment #{0}: {1}", [n.entityId, SHIPMENT_STATUS[d.status ?? 0]?.label ?? t("Problem")]), detail: join(d.reason, t("Order #{0}", [d.orderId])), to: `/shipments/${n.entityId}` }
    case "low-stock":
      return {
        icon: PackageXIcon,
        title: d.left ? t("Low stock: {0}", [d.product]) : t("Out of stock: {0}", [d.product]),
        detail: join(d.sku, d.warehouse ?? t("Whole store"), d.left ? t("{0} left", [d.left]) : null),
        to: `/inventory?q=${encodeURIComponent(d.sku || d.product || "")}`,
      }
    case "webhook-failed":
      return { icon: WebhookIcon, title: t("Webhook could not be delivered: {0}", [d.name]), detail: join(d.event, d.responseStatus ? `HTTP ${d.responseStatus}` : t("No answer")), to: `/webhooks/${n.entityId}` }
    case "late-payment":
      return { icon: BanknoteXIcon, title: t("Paid after it was canceled: order #{0}", [n.entityId]), detail: join(d.total === undefined ? null : money(d.total), t("Reopen the order or refund the payment")), to: `/orders/${n.entityId}` }
    case "email-problem":
      return {
        icon: MailWarningIcon,
        title: EMAIL_PROBLEM[d.problem ?? ""] ?? t("Problem with outgoing email"),
        detail: d.count ? t("{0} emails", [d.count]) : t("Email log"),
        to: d.problem === "UnknownResult" ? "/email-jobs?status=70" : "/email-jobs",
      }
    case "new-conversation":
      return { icon: MessagesSquareIcon, title: t("A customer is waiting"), detail: t("Conversation #{0}", [n.entityId]), to: `/conversations/${n.entityId}?scope=waiting` }
    default:
      return null
  }
}

export function NotificationBell() {
  const money = useMoney()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  // Stops by itself while the tab is in the background and catches up when it comes back.
  const { data } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => api<NotificationList>("/api/notifications"),
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
    retry: false,
  })
  const seen = useMutation({
    mutationFn: (id: number) => api(`/api/notifications/${id}/seen`, { method: "POST" }),
    meta: { silent: true },
  })

  // A word about what came in while the page was open (not about what was there when it was loaded).
  const known = useRef<number | null>(null)
  useEffect(() => {
    if (!data) return
    const newest = data.items[0]?.id ?? 0
    const fresh = known.current === null ? [] : data.items.filter((n) => n.isNew && n.id > known.current!)
    known.current = Math.max(newest, known.current ?? 0)
    if (!fresh.length) return
    const line = describe(fresh[0], money)
    if (fresh.length === 1 && line) toast.info(line.title, { description: line.detail, duration: TOAST_MS, action: { label: t("View"), onClick: () => navigate(line.to) } })
    else toast.info(t("{0} new notifications", [fresh.length]), { duration: TOAST_MS, action: { label: t("View"), onClick: () => setOpen(true) } })
  }, [data, money, navigate])

  const unseen = data?.unseenCount ?? 0
  const newest = data?.items[0]?.id
  // Also covers what arrives while the list is open.
  const { mutate: markSeen } = seen
  useEffect(() => {
    if (!open || !unseen || !newest) return
    markSeen(newest)
    // The dots of this opening stay until the next refresh.
    queryClient.setQueryData<NotificationList>(QUERY_KEY, (current) => (current ? { ...current, unseenCount: 0 } : current))
  }, [open, unseen, newest, markSeen, queryClient])

  const lines = (data?.items ?? []).flatMap((n) => {
    const line = describe(n, money)
    return line ? [{ n, line }] : []
  })

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon-sm" className="relative" aria-label={unseen ? t("Notifications, {0} unseen", [unseen]) : t("Notifications")} />}
      >
        <BellIcon />
        {unseen ? (
          <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-none font-medium text-white tabular-nums" aria-hidden>
            {unseen > 99 ? "99+" : unseen}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-1rem))] gap-0 p-0">
        <PopoverTitle className="border-b px-4 py-3">{t("Notifications")}</PopoverTitle>
        {lines.length ? (
          <ul className="max-h-[min(28rem,70svh)] divide-y overflow-y-auto">
            {lines.map(({ n, line }) => (
              <li key={n.id}>
                <Link to={line.to} onClick={() => setOpen(false)} className="flex items-start gap-3 px-4 py-3 outline-none hover:bg-muted focus-visible:bg-muted">
                  <line.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium break-words">{line.title}</span>
                    <span className="block break-words text-muted-foreground">{line.detail}</span>
                    <time className="block text-xs text-muted-foreground" dateTime={n.createdOn} title={formatDateTime(n.createdOn)}>
                      {timeAgo(n.createdOn)}
                    </time>
                  </span>
                  {n.isNew ? (
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-blue-500">
                      <span className="sr-only">{t("New")}</span>
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-8 text-center text-muted-foreground">{t("No notifications yet. New orders, return requests, failed deliveries and low stock show up here.")}</p>
        )}
      </PopoverContent>
    </Popover>
  )
}
