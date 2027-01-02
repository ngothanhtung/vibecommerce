import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightLeftIcon, CheckIcon, EllipsisIcon, HandIcon, HourglassIcon, InfoIcon, LockIcon, NotebookPenIcon, RotateCcwIcon, SendIcon, WifiOffIcon } from "lucide-react"
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { toast } from "sonner"
import { cn } from "cn"
import { EmptyState, ErrorState, Field, SelectInput } from "@/components/common"
import { StatusChip, StatusDot } from "@/components/status"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { api, ApiError, fetchGrid } from "@/lib/api"
import {
  ACTIVE,
  ChatLine,
  CLOSED,
  CONVERSATION_STATUS,
  ConversationFeed,
  CUSTOMER,
  isChatOff,
  isGone,
  PENDING,
  RESOLVED,
  useDrafts,
  WAITING,
  type ChatMessage,
  type ConversationDetail,
  type ConversationItem,
  type ConversationList,
  type ConversationNote,
} from "@/lib/chat"
import { dialogHeaderBar } from "@/lib/dialog"
import { formatDate, formatDateTime, timeAgo, useMoney } from "@/lib/format"
import { locale, t } from "@/lib/i18n"
import { ORDER_STATUS } from "@/lib/labels"
import { useCan, useSession } from "@/lib/session"

/*
  Live chat with customers: inbox, conversation and customer beside each other, because staff have to see who is waiting while
  they answer (the one list whose rows do not open a dialog). Narrow screens show the inbox or the conversation.
*/

type Scope = "waiting" | "mine" | "all"

const LISTS = ["conversations", "list"]
const REFRESH_MS = 30_000
const MAX_LENGTH = 4_000
const timeFormat = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" })

export default function ConversationsPage() {
  const params = useParams()
  const id = params.id ? Number(params.id) : null
  const can = useCan()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const dropDrafts = useDrafts((s) => s.drop)
  const [line, setLine] = useState<ChatLine | null>(null)
  const [online, setOnline] = useState<boolean | null>(null)
  const scopes: Scope[] = [...(can("support.handle") ? (["mine"] as const) : []), "waiting", ...(can("support.manage") ? (["all"] as const) : [])]
  const [search, setSearch] = useSearchParams()
  const scope = scopes.find((x) => x === search.get("scope")) ?? "waiting"
  const shownId = useRef(id)
  useEffect(() => {
    shownId.current = id
  }, [id])

  useEffect(() => {
    const opened = new ChatLine()
    let timer: ReturnType<typeof setTimeout> | undefined
    // Several things happen at once when a message arrives: one look at the lists is enough.
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: LISTS }), 300)
    }
    opened.listen((event, payload) => {
      if (event === "up" || event === "down") setOnline(event === "up")
      if (event === "TypingChanged") return
      if (event === "AccessRevoked") {
        const { conversationId } = payload as { conversationId: number }
        dropDrafts(conversationId)
        queryClient.removeQueries({ queryKey: ["conversations", conversationId] })
        if (shownId.current === conversationId) {
          toast.info(t("Conversation #{0} is no longer yours to handle.", [conversationId]))
          void navigate({ pathname: "/conversations", search: location.search }, { replace: true })
        }
      }
      refresh()
    })
    setLine(opened)
    return () => {
      clearTimeout(timer)
      opened.close()
      setLine(null)
    }
  }, [queryClient, navigate, dropDrafts])

  return (
    <Card className="h-[calc(100svh-7rem)] min-h-[28rem] flex-row gap-0 overflow-hidden rounded-lg py-0 md:h-[calc(100svh-8rem)]">
      <aside className={cn("flex min-h-0 w-full shrink-0 flex-col border-r lg:w-80", id !== null && "max-lg:hidden")} aria-label={t("Inbox")}>
        {online === false ? (
          <Alert className="rounded-none border-0 border-b">
            <WifiOffIcon />
            <AlertDescription>{t("The live connection was lost. The page looks for news every 30 seconds.")}</AlertDescription>
          </Alert>
        ) : null}
        <Inbox
          scopes={scopes}
          scope={scope}
          onScope={(next) => setSearch((p) => (p.set("scope", next), p.delete("status"), p))}
          selected={id}
        />
      </aside>
      <section className={cn("flex min-h-0 min-w-0 flex-1", id === null && "max-lg:hidden")} aria-label={t("Conversation")}>
        {id === null ? (
          <EmptyState className="m-auto" title={t("No conversation open")} description={t("Pick one from the inbox, or take a customer who is waiting.")} />
        ) : line ? (
          <ConversationPane key={id} id={id} line={line} />
        ) : null}
      </section>
    </Card>
  )
}

const SCOPE_LABEL: Record<Scope, string> = { mine: t("Mine"), waiting: t("Waiting"), all: t("All") }

function Inbox({ scopes, scope, onScope, selected }: { scopes: Scope[]; scope: Scope; onScope: (scope: Scope) => void; selected: number | null }) {
  const [search, setSearch] = useSearchParams()
  const status = scope === "waiting" ? "" : (search.get("status") ?? "")
  const query = useInfiniteQuery({
    queryKey: [...LISTS, scope, status],
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ scope, limit: "30", ...(status ? { status } : {}), ...(pageParam ? { cursor: pageParam } : {}) })
      return api<ConversationList>(`/api/chat/conversations?${params}`)
    },
    initialPageParam: "",
    getNextPageParam: (last) => last.nextCursor,
    refetchInterval: REFRESH_MS,
    retry: (count, error) => !(error instanceof ApiError && error.status < 500 && error.status > 0) && count < 2,
  })
  const summary = query.data?.pages[0]
  const items = query.data?.pages.flatMap((p) => p.items) ?? []

  return (
    <>
      <div className="grid gap-3 border-b p-3">
        <Tabs value={scope} onValueChange={(next) => onScope(next as Scope)}>
          <TabsList className="w-full">
            {scopes.map((x) => (
              <TabsTrigger key={x} value={x}>
                {SCOPE_LABEL[x]}
                {x === "waiting" && summary?.waitingCount ? <Badge variant="secondary">{summary.waitingCount}</Badge> : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        {scope === "waiting" ? (
          <p className="text-sm text-muted-foreground">
            {summary?.oldestWaitingOn ? t("Waiting longest: {0}", [timeAgo(summary.oldestWaitingOn)]) : t("Customers who wrote and have no staff member yet.")}
          </p>
        ) : (
          <SelectInput
            className="w-full"
            aria-label={t("Status")}
            value={status}
            onValueChange={(next) => setSearch((p) => (next ? p.set("status", next) : p.delete("status"), p), { replace: true })}
            clearLabel={t("All statuses")}
            options={Object.entries(CONVERSATION_STATUS).map(([value, x]) => ({ value, label: x.label }))}
          />
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.error && !isChatOff(query.error) ? (
          <div className="p-3">
            <ErrorState error={query.error} />
          </div>
        ) : null}
        {isChatOff(query.error) ? (
          <ChatOff />
        ) : query.isPending ? (
          <div className="grid gap-3 p-3">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        ) : items.length ? (
          <ul className="divide-y">
            {items.map((item) => (
              <li key={item.id}>
                <InboxRow item={item} selected={item.id === selected} showAgent={scope === "all"} />
              </li>
            ))}
          </ul>
        ) : query.data ? (
          <EmptyState title={scope === "waiting" ? t("Nobody is waiting") : t("No conversations")} />
        ) : null}
        {query.hasNextPage ? (
          <div className="p-3 text-center">
            <Button variant="outline" size="sm" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
              {t("Show more")}
            </Button>
          </div>
        ) : null}
      </div>
    </>
  )
}

function ChatOff() {
  const can = useCan()
  return (
    <EmptyState
      title={t("Live chat is turned off.")}
      description={t("Customers do not see the chat button. Turn it on in the settings of the store.")}
      action={
        can("settings.store.manage") ? (
          <Button variant="outline" render={<Link to="/settings" />}>
            {t("Settings")}
          </Button>
        ) : undefined
      }
    />
  )
}

function InboxRow({ item, selected, showAgent }: { item: ConversationItem; selected: boolean; showAgent: boolean }) {
  const [search] = useSearchParams()
  const status = CONVERSATION_STATUS[item.status]
  return (
    <Link
      to={{ pathname: `/conversations/${item.id}`, search: search.toString() }}
      aria-current={selected ? "page" : undefined}
      className={cn("grid gap-1 px-4 py-3 text-sm outline-none hover:bg-muted/50 focus-visible:bg-muted", selected && "bg-muted hover:bg-muted")}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="truncate font-medium">{item.customerName === null ? t("Conversation #{0}", [item.id]) : customerLabel(item.customerName, item.isGuest, item.id)}</span>
        <time className="shrink-0 text-xs text-muted-foreground" dateTime={item.lastMessageOn} title={formatDateTime(item.lastMessageOn)}>
          {timeAgo(item.lastMessageOn)}
        </time>
      </span>
      {item.preview !== null ? (
        <span className="flex items-center justify-between gap-2">
          <span className={cn("truncate", item.unreadCount ? "text-foreground" : "text-muted-foreground")}>
            {item.previewKind === CUSTOMER ? item.preview : t("Store: {0}", [item.preview])}
          </span>
          {item.unreadCount ? <Badge aria-label={t("{0} unread", [item.unreadCount])}>{item.unreadCount}</Badge> : null}
        </span>
      ) : null}
      <span className="flex items-center justify-between gap-2 text-muted-foreground">
        <StatusDot tone={status?.tone ?? "grey"}>{status?.label}</StatusDot>
        {showAgent && item.assignedAgentName ? <span className="truncate">{item.assignedAgentName}</span> : null}
      </span>
    </Link>
  )
}

/** All guests are called the same: the number tells them apart. */
const customerLabel = (name: string, isGuest: boolean | null, id: number) => (isGuest ? t("Guest #{0}", [id]) : name)

function useFeed(id: number, line: ChatLine) {
  const [feed, setFeed] = useState<ConversationFeed | null>(null)
  useEffect(() => {
    const opened = new ConversationFeed(id, line)
    setFeed(opened)
    return () => opened.close()
  }, [id, line])
  return feed
}

function ConversationPane({ id, line }: { id: number; line: ChatLine }) {
  const feed = useFeed(id, line)
  return feed ? <OpenConversation id={id} feed={feed} /> : null
}

function OpenConversation({ id, feed }: { id: number; feed: ConversationFeed }) {
  const state = useSyncExternalStore(feed.subscribe, feed.snapshot)
  const [mode, setMode] = useState<"reply" | "note">("reply")
  const { detail } = state

  if (state.error && (!detail || isChatOff(state.error))) {
    if (isGone(state.error)) return <NotMine id={id} onTaken={() => void feed.sync()} />
    return (
      <div className="m-auto p-4">
        {isChatOff(state.error) ? <ChatOff /> : <ErrorState error={state.error} />}
        {isChatOff(state.error) ? null : (
          <Button className="mt-3" variant="outline" onClick={() => void feed.sync()}>
            {t("Try again")}
          </Button>
        )}
      </div>
    )
  }
  if (!detail) {
    return (
      <div className="grid flex-1 content-start gap-3 p-4">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-16 w-2/3" />
        <Skeleton className="ml-auto h-16 w-2/3" />
      </div>
    )
  }

  return (
    <>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <ConversationHeader detail={detail} onChanged={() => void feed.sync()} />
        <div className="border-b px-3 py-2">
          <Tabs value={mode} onValueChange={(next) => setMode(next as "reply" | "note")}>
            <TabsList>
              <TabsTrigger value="reply">{t("Messages")}</TabsTrigger>
              <TabsTrigger value="note">
                <LockIcon aria-hidden /> {t("Internal notes")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        {mode === "reply" ? <Messages feed={feed} detail={detail} /> : <Notes id={id} />}
      </div>
      <aside className="hidden w-72 shrink-0 overflow-y-auto border-l xl:block" aria-label={t("Customer")}>
        <CustomerPanel detail={detail} />
      </aside>
    </>
  )
}

/** A conversation this staff member may not read: it may still be waiting for somebody to take it. */
function NotMine({ id, onTaken }: { id: number; onTaken: () => void }) {
  const can = useCan()
  const waiting = useQuery({
    queryKey: [...LISTS, "waiting", "find"],
    queryFn: () => api<ConversationList>("/api/chat/conversations?scope=waiting&limit=100"),
    refetchInterval: REFRESH_MS,
  })
  const item = waiting.data?.items.find((x) => x.id === id)
  const claim = useChange(id, onTaken)
  if (waiting.isPending) return <Skeleton className="m-4 h-16 flex-1" />
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex h-14 items-center border-b px-3 lg:hidden">
        <BackToInbox />
      </div>
      {item ? (
        <EmptyState
          className="m-auto"
          title={t("A customer is waiting")}
          description={can("support.handle") ? t("Waiting since {0}. Take the conversation to read and answer it.", [timeAgo(item.createdOn)]) : t("Waiting since {0}. Only staff who answer customers can read it.", [timeAgo(item.createdOn)])}
          action={
            can("support.handle") ? (
              <Button disabled={claim.isPending} onClick={() => claim.mutate({ action: "claim", body: { expectedVersion: item.version } })}>
                <HandIcon aria-hidden /> {t("Take the conversation")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <EmptyState className="m-auto" title={t("Nothing to show")} description={t("The conversation does not exist, or a colleague is handling it.")} />
      )}
    </div>
  )
}

function BackToInbox() {
  const [search] = useSearchParams()
  return (
    <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label={t("Back to the inbox")} render={<Link to={{ pathname: "/conversations", search: search.toString() }} />}>
      <ArrowLeftIcon />
    </Button>
  )
}

type Change = { action: "claim" | "transfer" | "status"; body: Record<string, unknown> }

/** Claim, hand over or change the status. Somebody was faster (409): say so and look again. */
function useChange(id: number, onChanged: () => void) {
  const queryClient = useQueryClient()
  const [, setSearch] = useSearchParams()
  return useMutation({
    mutationFn: ({ action, body }: Change) => api<ConversationItem>(`/api/chat/conversations/${id}/${action}`, { method: "POST", json: body }),
    onSuccess: (_, { action }) => {
      // It left the queue: the inbox goes along to where it is now.
      if (action === "claim") setSearch({ scope: "mine" }, { replace: true })
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: LISTS })
      onChanged()
    },
  })
}

function ConversationHeader({ detail, onChanged }: { detail: ConversationDetail; onChanged: () => void }) {
  const can = useCan()
  const change = useChange(detail.id, onChanged)
  const [transfer, setTransfer] = useState(false)
  const status = CONVERSATION_STATUS[detail.status]
  const setStatus = (next: number) => change.mutate({ action: "status", body: { status: next, expectedVersion: detail.version } })
  const mayChange = detail.canWrite || detail.canManage
  const isOpen = [WAITING, ACTIVE, PENDING].includes(detail.status)
  const action = (label: string, icon: ReactNode, onClick: () => void, primary = false) => (
    <Button size="sm" variant={primary ? "default" : "outline"} disabled={change.isPending} onClick={onClick} title={label}>
      {icon} <span className="max-sm:sr-only">{label}</span>
    </Button>
  )

  return (
    <header className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2">
      <BackToInbox />
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base font-medium">{customerLabel(detail.customerName, detail.isGuest, detail.id)}</h1>
        <p className="truncate text-sm text-muted-foreground">
          #{detail.id} · {detail.assignedAgentName ? t("Handled by {0}", [detail.assignedAgentName]) : t("Nobody has taken it yet")}
        </p>
      </div>
      <StatusChip tone={status?.tone ?? "grey"}>{status?.label}</StatusChip>
      <div className="flex flex-wrap items-center gap-2">
        {detail.status === WAITING && can("support.handle")
          ? action(t("Take the conversation"), <HandIcon aria-hidden />, () => change.mutate({ action: "claim", body: { expectedVersion: detail.version } }), true)
          : null}
        {detail.status === ACTIVE && mayChange ? action(t("Wait for the customer"), <HourglassIcon aria-hidden />, () => setStatus(PENDING)) : null}
        {(detail.status === ACTIVE || detail.status === PENDING) && mayChange ? action(t("Resolve"), <CheckIcon aria-hidden />, () => setStatus(RESOLVED)) : null}
        {detail.status === RESOLVED && mayChange ? action(t("Close the conversation"), <LockIcon aria-hidden />, () => setStatus(CLOSED)) : null}
        {detail.status === CLOSED && detail.canManage ? action(t("Reopen"), <RotateCcwIcon aria-hidden />, () => setStatus(WAITING)) : null}
        {isOpen && mayChange ? action(detail.assignedAgentId ? t("Hand over") : t("Assign"), <ArrowRightLeftIcon aria-hidden />, () => setTransfer(true)) : null}
        <Popover>
          <PopoverTrigger render={<Button variant="ghost" size="icon-sm" className="xl:hidden" aria-label={t("Customer")} />}>
            <InfoIcon />
          </PopoverTrigger>
          <PopoverContent align="end" className="max-h-[70svh] w-80 overflow-y-auto p-0">
            <CustomerPanel detail={detail} />
          </PopoverContent>
        </Popover>
      </div>
      {transfer ? <TransferDialog detail={detail} change={change} onClose={() => setTransfer(false)} /> : null}
    </header>
  )
}

function TransferDialog({ detail, change, onClose }: { detail: ConversationDetail; change: ReturnType<typeof useChange>; onClose: () => void }) {
  const [agentId, setAgentId] = useState("")
  const [reason, setReason] = useState("")
  const agents = useQuery({ queryKey: ["conversations", "agents"], queryFn: () => api<{ id: number; displayName: string }[]>("/api/chat/agents") })
  const others = (agents.data ?? []).filter((x) => x.id !== detail.assignedAgentId)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          className="contents"
          onSubmit={(e) => {
            e.preventDefault()
            change.mutate({ action: "transfer", body: { agentId: Number(agentId), expectedVersion: detail.version, reason: reason.trim() || null } }, { onSettled: onClose })
          }}
        >
          <DialogHeader className={dialogHeaderBar}>
            <DialogTitle>{detail.assignedAgentId ? t("Hand over the conversation") : t("Assign the conversation")}</DialogTitle>
            <DialogDescription>{t("The colleague sees every message and note. Whoever had it before no longer does.")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            {agents.error ? <ErrorState error={agents.error} /> : null}
            <Field label={t("Colleague")} htmlFor="chat-agent" required hint={agents.data && !others.length ? t("Nobody else may answer customers. Give a role the permission first.") : undefined}>
              <SelectInput
                id="chat-agent"
                className="w-full"
                value={agentId}
                onValueChange={setAgentId}
                placeholder={t("Choose a colleague")}
                options={others.map((x) => ({ value: x.id, label: x.displayName }))}
              />
            </Field>
            <Field label={t("Reason")} htmlFor="chat-reason">
              <Input id="chat-reason" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
            </Field>
          </div>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>{t("Cancel")}</DialogClose>
            <Button type="submit" disabled={!agentId || change.isPending}>
              {detail.assignedAgentId ? t("Hand over") : t("Assign")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Pixels from the end that still count as being there. */
const AT_END = 60

function Messages({ feed, detail }: { feed: ConversationFeed; detail: ConversationDetail }) {
  const { messages, outbox, hasOlder, loadingOlder, typing } = useSyncExternalStore(feed.subscribe, feed.snapshot)
  const log = useRef<HTMLDivElement>(null)
  /** Where the reader was before the rows changed. */
  const place = useRef({ atEnd: true, fromEnd: 0, first: 0 })
  const [newBelow, setNewBelow] = useState(false)
  const lastSeq = messages.at(-1)?.seq ?? 0
  const firstSeq = messages[0]?.seq ?? 0
  const seenBy = useRef(0)

  const markSeen = () => {
    const box = log.current
    if (!box || document.hidden) return
    const end = box.getBoundingClientRect().bottom
    const seen = [...box.querySelectorAll<HTMLElement>("[data-seq]")].findLast((x) => x.getBoundingClientRect().top + 24 < end)
    void feed.markRead(Number(seen?.dataset.seq ?? 0))
  }

  useLayoutEffect(() => {
    const box = log.current
    if (!box) return
    if (firstSeq < place.current.first) box.scrollTop = box.scrollHeight - place.current.fromEnd
    else if (place.current.atEnd || outbox.at(-1)?.state === "sending") box.scrollTop = box.scrollHeight
    else if (lastSeq > seenBy.current) setNewBelow(true)
    place.current = { ...place.current, first: firstSeq, fromEnd: box.scrollHeight - box.scrollTop }
    seenBy.current = lastSeq
  }, [firstSeq, lastSeq, outbox, typing])

  const canWrite = detail.canWrite
  useEffect(() => {
    markSeen()
    document.addEventListener("visibilitychange", markSeen)
    return () => document.removeEventListener("visibilitychange", markSeen)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- markSeen reads the DOM and the feed, nothing of this render
  }, [feed, lastSeq, canWrite])

  const onScroll = () => {
    const box = log.current!
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < AT_END
    place.current = { atEnd, fromEnd: box.scrollHeight - box.scrollTop, first: firstSeq }
    if (atEnd) setNewBelow(false)
    if (box.scrollTop < AT_END && hasOlder) void feed.loadOlder()
    markSeen()
  }

  const lastMine = messages.findLast((m) => m.senderKind !== CUSTOMER)?.seq
  return (
    <>
      <div className="relative min-h-0 flex-1">
        <div
          ref={log}
          onScroll={onScroll}
          role="log"
          aria-live="polite"
          aria-label={t("Messages")}
          tabIndex={0}
          className="h-full overflow-y-auto overscroll-contain bg-muted/30 p-4 outline-none [overflow-anchor:none] focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          {loadingOlder ? <p className="pb-3 text-center text-sm text-muted-foreground">{t("Loading…")}</p> : null}
          {messages.map((m, i) => (
            <MessageRow key={m.clientMessageId} message={m} previous={messages[i - 1]} note={m.seq === lastMine ? (m.seq <= detail.peerReadSeq ? t("Seen") : t("Sent")) : null} />
          ))}
          {outbox.map((m) => (
            <div key={m.clientMessageId} className="mt-2 flex flex-col items-end gap-1">
              <Bubble mine failed={m.state === "failed"}>
                {m.text}
              </Bubble>
              {m.state === "sending" ? (
                <p className="text-xs text-muted-foreground">{t("Sending…")}</p>
              ) : (
                <p className="flex flex-wrap items-center justify-end gap-x-2 text-xs text-destructive">
                  {t("Not sent.")} {m.error}
                  <Button variant="link" size="xs" onClick={() => feed.retry(m)}>
                    {t("Send again")}
                  </Button>
                  <Button variant="link" size="xs" onClick={() => feed.discard(m)}>
                    {t("Delete")}
                  </Button>
                </p>
              )}
            </div>
          ))}
          {typing ? (
            <p className="mt-2 flex items-center gap-1 text-sm text-muted-foreground">
              <EllipsisIcon className="size-4 animate-pulse" aria-hidden /> {t("The customer is typing…")}
            </p>
          ) : null}
        </div>
        {newBelow ? (
          <Button
            variant="outline"
            size="sm"
            className="absolute bottom-3 left-1/2 -translate-x-1/2 shadow-sm"
            onClick={() => {
              const box = log.current!
              box.scrollTop = box.scrollHeight
              setNewBelow(false)
            }}
          >
            <ArrowDownIcon aria-hidden /> {t("New messages")}
          </Button>
        ) : null}
      </div>
      {detail.status === CLOSED ? (
        <p className="border-t px-4 py-3 text-sm text-muted-foreground">{t("This conversation is closed.")}</p>
      ) : detail.canWrite ? (
        <ReplyComposer id={detail.id} feed={feed} />
      ) : (
        <p className="border-t px-4 py-3 text-sm text-muted-foreground">{t("You are reading along. Only the staff member in charge can answer.")}</p>
      )}
    </>
  )
}

function Bubble({ mine, failed, children }: { mine?: boolean; failed?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "max-w-[85%] rounded-lg border px-3 py-2 text-sm break-words whitespace-pre-wrap sm:max-w-[70%]",
        failed ? "border-destructive bg-background" : mine ? "border-primary bg-primary text-primary-foreground" : "bg-background"
      )}
    >
      {children}
    </div>
  )
}

const ORDER_CARD = 3

function MessageRow({ message: m, previous, note }: { message: ChatMessage; previous?: ChatMessage; note: string | null }) {
  const session = useSession()
  const can = useCan()
  const fromStore = m.senderKind !== CUSTOMER
  const newDay = !previous || formatDate(previous.createdOn) !== formatDate(m.createdOn)
  const newSender = newDay || previous.senderKind !== m.senderKind || previous.senderDisplayName !== m.senderDisplayName
  const card = m.context
  const body = card ? (
    <>
      {card.imageUrl ? <img src={card.imageUrl} alt="" className="size-10 rounded-sm object-cover" /> : null}
      <span className="min-w-0">
        <span className="block truncate font-medium">{m.type === ORDER_CARD ? t("Order {0}", [card.title]) : card.title}</span>
        {card.orderStatus !== null ? <span className="text-muted-foreground">{t("When asked: {0}", [orderStatusLabel(card.orderStatus)])}</span> : null}
      </span>
    </>
  ) : null
  const cardClass = "mb-2 flex items-center gap-2 rounded-md border bg-background p-2 text-foreground"
  return (
    <div data-seq={m.seq}>
      {newDay ? <p className="py-3 text-center text-xs text-muted-foreground">{formatDate(m.createdOn)}</p> : null}
      <div className={cn("flex flex-col gap-1", newSender ? "mt-3" : "mt-1.5", fromStore ? "items-end" : "items-start")}>
        {newSender ? <p className="text-xs text-muted-foreground">{fromStore ? m.senderDisplayName : t("Customer")}</p> : null}
        <Bubble mine={fromStore}>
          {card && m.type === ORDER_CARD && can("orders.view") ? (
            <Link to={`/orders/${card.referenceId}`} className={cn(cardClass, "hover:bg-muted")}>
              {body}
            </Link>
          ) : card && m.type !== ORDER_CARD && card.slug ? (
            <a href={`${session.storefrontUrl.replace(/\/$/, "")}/${encodeURIComponent(card.slug)}`} target="_blank" rel="noreferrer" className={cn(cardClass, "hover:bg-muted")}>
              {body}
            </a>
          ) : card ? (
            <div className={cardClass}>{body}</div>
          ) : null}
          {m.text}
        </Bubble>
        <p className="text-xs text-muted-foreground">
          <time dateTime={m.createdOn} title={formatDateTime(m.createdOn)}>
            {timeFormat.format(new Date(m.createdOn))}
          </time>
          {note ? ` · ${note}` : null}
        </p>
      </div>
    </div>
  )
}

/** OrderStatus on the server, by number. */
const ORDER_STATUS_NAME: Record<number, string> = {
  1: "New", 10: "OnHold", 20: "PendingPayment", 30: "PaymentReceived", 35: "PaymentFailed", 40: "Invoiced", 50: "Shipping", 60: "Shipped", 70: "Complete", 80: "Canceled", 90: "Refunded", 100: "Closed",
}
const orderStatusLabel = (status: number) => ORDER_STATUS[ORDER_STATUS_NAME[status]]?.label ?? String(status)

/** Enter sends, Shift+Enter breaks the line; while an input method is composing, Enter picks a word. */
const sendOnEnter = (send: () => void) => (e: KeyboardEvent) => {
  if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return
  e.preventDefault()
  send()
}

function ReplyComposer({ id, feed }: { id: number; feed: ConversationFeed }) {
  const key = `${id}:reply`
  const text = useDrafts((s) => s.drafts[key] ?? "")
  const setDraft = useDrafts((s) => s.set)
  const send = () => {
    if (!text.trim()) return
    feed.send(text.trim())
    setDraft(key, "")
  }
  return (
    <form
      className="flex items-end gap-2 border-t p-3"
      onSubmit={(e) => {
        e.preventDefault()
        send()
      }}
    >
      <Textarea
        autoFocus
        rows={1}
        maxLength={MAX_LENGTH}
        className="max-h-40 min-h-9"
        aria-label={t("Reply to the customer")}
        placeholder={t("Write an answer…")}
        value={text}
        onChange={(e) => {
          setDraft(key, e.target.value)
          if (e.target.value.trim()) feed.typing()
        }}
        onBlur={() => feed.stopTyping()}
        onKeyDown={sendOnEnter(send)}
      />
      <Button type="submit" disabled={!text.trim()}>
        <SendIcon aria-hidden /> {t("Send")}
      </Button>
    </form>
  )
}

/** Notes of the staff: their own list, colour, button and address, so that one never goes to the customer by mistake. */
function Notes({ id }: { id: number }) {
  const key = `${id}:note`
  const text = useDrafts((s) => s.drafts[key] ?? "")
  const setDraft = useDrafts((s) => s.set)
  const queryClient = useQueryClient()
  const queryKey = ["conversations", id, "notes"]
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => api<{ items: ConversationNote[]; hasMore: boolean }>(`/api/chat/conversations/${id}/notes${pageParam ? `?beforeId=${pageParam}` : ""}`),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.hasMore ? last.items[0].id : undefined),
    refetchInterval: REFRESH_MS,
  })
  const notes = [...(query.data?.pages ?? [])].reverse().flatMap((p) => p.items)
  const add = useMutation({
    mutationFn: () => api(`/api/chat/conversations/${id}/notes`, { method: "POST", json: { text: text.trim() } }),
    onSuccess: () => {
      setDraft(key, "")
      return queryClient.invalidateQueries({ queryKey })
    },
  })
  const submit = () => {
    if (text.trim() && !add.isPending) add.mutate()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-amber-50 dark:bg-amber-950/30">
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {query.error ? <ErrorState error={query.error} /> : null}
        {query.hasNextPage ? (
          <div className="pb-3 text-center">
            <Button variant="outline" size="sm" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
              {t("Older notes")}
            </Button>
          </div>
        ) : null}
        {query.isSuccess && !notes.length ? <p className="py-6 text-center text-sm text-muted-foreground">{t("No notes yet.")}</p> : null}
        <ul className="grid gap-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-md border border-amber-200 bg-background p-3 text-sm dark:border-amber-900">
              <p className="break-words whitespace-pre-wrap">{n.text}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {n.authorName} · {formatDateTime(n.createdOn)}
              </p>
            </li>
          ))}
        </ul>
      </div>
      <form
        className="grid gap-2 border-t border-amber-200 p-3 dark:border-amber-900"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <p className="flex items-center gap-1.5 text-sm font-medium text-amber-900 dark:text-amber-200">
          <LockIcon className="size-3.5" aria-hidden /> {t("Internal note: the customer never sees it")}
        </p>
        <div className="flex items-end gap-2">
          <Textarea
            rows={1}
            maxLength={MAX_LENGTH}
            className="max-h-40 min-h-9 bg-background"
            aria-label={t("Internal note")}
            placeholder={t("Write a note for colleagues…")}
            value={text}
            onChange={(e) => setDraft(key, e.target.value)}
            onKeyDown={sendOnEnter(submit)}
          />
          <Button type="submit" variant="outline" disabled={!text.trim() || add.isPending}>
            <NotebookPenIcon aria-hidden /> {t("Save note")}
          </Button>
        </div>
      </form>
    </div>
  )
}

type CustomerProfile = { id: number; email: string | null; phoneNumber: string | null; createdOn: string }
type OrderRow = { id: number; createdOn: string; orderStatus: string; orderTotal: number }

function CustomerPanel({ detail }: { detail: ConversationDetail }) {
  const can = useCan()
  const money = useMoney()
  const showProfile = can("customers.view") && !detail.isGuest
  const showOrders = can("orders.view")
  const profile = useQuery({ queryKey: ["user", String(detail.customerId)], queryFn: () => api<CustomerProfile>(`/api/customers/${detail.customerId}`), enabled: showProfile })
  const orders = useQuery({
    queryKey: ["orders", "customer", detail.customerId, "chat"],
    queryFn: () => fetchGrid<OrderRow>("/api/orders/grid", { page: 1, pageSize: 5, search: { CustomerId: detail.customerId }, sort: { predicate: "CreatedOn", reverse: true } }),
    enabled: showOrders,
  })
  const history = useMemo(() => [...detail.assignments].reverse(), [detail.assignments])

  return (
    <div className="divide-y text-sm">
      <div className="grid gap-1 p-4">
        <h2 className="font-medium">{customerLabel(detail.customerName, detail.isGuest, detail.id)}</h2>
        {detail.isGuest ? <p className="text-muted-foreground">{t("Writes without an account.")}</p> : null}
        {profile.data?.email ? <p className="break-all text-muted-foreground">{profile.data.email}</p> : null}
        {profile.data?.phoneNumber ? <p className="text-muted-foreground">{profile.data.phoneNumber}</p> : null}
        {showProfile ? (
          <Link to={`/customers/${detail.customerId}`} className="hover:underline">
            {t("Open the customer")}
          </Link>
        ) : null}
      </div>
      {showOrders ? (
        <div className="p-4">
          <h2 className="font-medium">{t("Latest orders")}</h2>
          {orders.error ? <p className="mt-2 text-destructive">{orders.error.message}</p> : null}
          {orders.data && !orders.data.items.length ? <p className="mt-2 text-muted-foreground">{t("The customer has not ordered yet.")}</p> : null}
          <ul className="mt-2 grid gap-2">
            {orders.data?.items.map((o) => (
              <li key={o.id}>
                <Link to={`/orders/${o.id}`} className="grid gap-0.5 rounded-md border p-2 hover:bg-muted">
                  <span className="flex justify-between gap-2">
                    <span className="font-medium">#{o.id}</span>
                    <span className="tabular-nums">{money(o.orderTotal)}</span>
                  </span>
                  <span className="flex justify-between gap-2 text-muted-foreground">
                    <StatusDot tone={ORDER_STATUS[o.orderStatus]?.tone ?? "grey"}>{ORDER_STATUS[o.orderStatus]?.label ?? o.orderStatus}</StatusDot>
                    {formatDate(o.createdOn)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="p-4">
        <h2 className="font-medium">{t("Conversation")}</h2>
        <dl className="mt-2 grid gap-1 text-muted-foreground">
          <div className="flex justify-between gap-2">
            <dt>{t("Started")}</dt>
            <dd>{formatDateTime(detail.createdOn)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>{t("First answer")}</dt>
            <dd>{detail.firstResponseOn ? formatDateTime(detail.firstResponseOn) : "—"}</dd>
          </div>
        </dl>
        <ol className="mt-3 grid gap-2">
          {history.map((a, i) => (
            <li key={i} className="border-l-2 pl-2">
              <p>{a.toName ? t("{0} → {1}", [a.fromName ?? t("Waiting"), a.toName]) : t("{0} → {1}", [a.fromName ?? "—", t("Waiting")])}</p>
              {a.reason ? <p className="break-words text-muted-foreground">{a.reason}</p> : null}
              <p className="text-xs text-muted-foreground">
                {a.byName ?? t("System")} · {formatDateTime(a.createdOn)}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
