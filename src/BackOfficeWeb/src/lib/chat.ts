import { HttpTransportType, HubConnectionBuilder, LogLevel, type HubConnection } from "@microsoft/signalr"
import { create } from "zustand"
import type { StatusTone } from "@/components/status"
import { api, ApiError, isUnreachable } from "@/lib/api"
import { t, translateMessage } from "@/lib/i18n"

/*
  Live chat with customers (api/chat and the hub at /api/chat/hub). Everything is loaded and can be sent over HTTP; the live
  connection makes it arrive at once. `ChatLine` keeps the connection, `ConversationFeed` the messages of the open conversation.
*/

export const WAITING = 10
export const ACTIVE = 20
export const PENDING = 30
export const RESOLVED = 40
export const CLOSED = 50

export const CONVERSATION_STATUS: Record<number, { label: string; tone: StatusTone }> = {
  [WAITING]: { label: t("Waiting for staff"), tone: "amber" },
  [ACTIVE]: { label: t("In conversation"), tone: "blue" },
  [PENDING]: { label: t("Waiting for the customer"), tone: "amber" },
  [RESOLVED]: { label: t("Resolved"), tone: "green" },
  [CLOSED]: { label: t("Conversation closed"), tone: "grey" },
}

export const CUSTOMER = 1

/** In a list: everything after `lastMessageOn` is null for somebody who may not read the conversation. */
export type ConversationItem = {
  id: number
  status: number
  version: number
  createdOn: string
  lastMessageOn: string
  customerName: string | null
  isGuest: boolean | null
  assignedAgentId: number | null
  assignedAgentName: string | null
  isMine: boolean | null
  preview: string | null
  previewKind: number | null
  unreadCount: number | null
}

export type ConversationList = { items: ConversationItem[]; nextCursor: string | null; waitingCount: number; oldestWaitingOn: string | null }

export type ConversationDetail = {
  id: number
  status: number
  version: number
  createdOn: string
  lastMessageOn: string
  firstResponseOn: string | null
  closedOn: string | null
  customerId: number
  customerName: string
  isGuest: boolean
  assignedAgentId: number | null
  assignedAgentName: string | null
  lastSeq: number
  lastReadSeq: number
  peerReadSeq: number
  unreadCount: number
  canWrite: boolean
  canManage: boolean
  assignments: { createdOn: string; fromName: string | null; toName: string | null; byName: string | null; reason: string | null }[]
}

export type ChatMessage = {
  id: number
  conversationId: number
  seq: number
  clientMessageId: string
  senderKind: number
  senderDisplayName: string | null
  isMine: boolean
  type: number
  text: string
  context: { referenceId: number; title: string; imageUrl: string | null; slug: string | null; orderStatus: number | null } | null
  createdOn: string
}

export type ConversationNote = { id: number; authorName: string | null; isMine: boolean; text: string; createdOn: string }

type MessagePage = { items: ChatMessage[]; hasMore: boolean; lastSeq: number }

/** Written here but not known to be saved. */
export type OutgoingMessage = { clientMessageId: string; text: string; state: "sending" | "failed"; error: string }

const NOT_FOUND = "chat-not-found"
/** Nothing of the conversation may be shown (any more). */
export const isGone = (error: unknown) => error instanceof ApiError && error.status === 404
export const isChatOff = (error: unknown) => error instanceof ApiError && error.code === "chat-disabled"

// crypto.randomUUID only exists on https and localhost.
const uuid = () =>
  crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16))

/** What was typed but not sent, per conversation and mode ("12:reply", "12:note"); gone with the tab. */
export const useDrafts = create<{ drafts: Record<string, string>; set: (key: string, text: string) => void; drop: (conversationId: number) => void }>((set) => ({
  drafts: {},
  set: (key, text) => set((s) => ({ drafts: { ...s.drafts, [key]: text } })),
  drop: (id) => set((s) => ({ drafts: Object.fromEntries(Object.entries(s.drafts).filter(([key]) => !key.startsWith(`${id}:`))) })),
}))

type LineEvents = {
  MessageReceived: ChatMessage
  ConversationChanged: { conversationId: number; version: number }
  ReadAdvanced: { conversationId: number; readerKind: number; throughSeq: number }
  TypingChanged: { conversationId: number; isTyping: boolean }
  AccessRevoked: { conversationId: number }
  ResyncRequested: undefined
  /** The connection came up (again): events may have been missed. */
  up: undefined
  /** The connection broke, or could not be made. */
  down: undefined
}
const EVENTS = ["MessageReceived", "ConversationChanged", "ReadAdvanced", "TypingChanged", "AccessRevoked", "ResyncRequested"] as const

type Listener = <K extends keyof LineEvents>(event: K, payload: LineEvents[K]) => void

/** One connection that is opened again whenever it breaks, until `close()`. */
export class ChatLine {
  private hub: HubConnection | null = null
  private wanted = true
  private timer: ReturnType<typeof setTimeout> | undefined
  private listeners = new Set<Listener>()

  constructor() {
    void this.run(0)
  }

  get online() {
    return this.hub !== null
  }

  listen(listener: Listener) {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  private emit: Listener = (event, payload) => this.listeners.forEach((listener) => listener(event, payload))

  private async run(attempt: number) {
    const hub = new HubConnectionBuilder()
      .withUrl("/api/chat/hub", { transport: HttpTransportType.WebSockets, skipNegotiation: true })
      .configureLogging(LogLevel.None)
      .build()
    for (const event of EVENTS) hub.on(event, (payload) => this.emit(event, payload))
    hub.onclose(() => {
      this.hub = null
      this.again(0)
    })
    try {
      await hub.start()
    } catch {
      this.again(attempt + 1)
      return
    }
    if (!this.wanted) {
      void hub.stop()
      return
    }
    this.hub = hub
    this.emit("up", undefined)
  }

  private again(attempt: number) {
    if (!this.wanted) return
    this.emit("down", undefined)
    this.timer = setTimeout(() => void this.run(attempt), Math.min(30_000, 1_000 * 2 ** attempt) * (0.75 + Math.random() / 2))
  }

  /** A refusal becomes an ApiError with its code, no answer one without. */
  async call<T>(method: string, ...args: unknown[]): Promise<T> {
    if (!this.hub) throw new ApiError("", 0)
    try {
      return await this.hub.invoke<T>(method, ...args)
    } catch (error) {
      const refusal = /HubException: ([a-z-]+): (.+)$/s.exec(error instanceof Error ? error.message : "")
      throw refusal ? new ApiError(translateMessage(refusal[2]), refusal[1] === NOT_FOUND ? 404 : 409, {}, refusal[1]) : new ApiError("", 0)
    }
  }

  send(method: string, ...args: unknown[]) {
    this.hub?.send(method, ...args).catch(() => {})
  }

  close() {
    this.wanted = false
    clearTimeout(this.timer)
    this.listeners.clear()
    void this.hub?.stop()
  }
}

export type FeedState = {
  detail: ConversationDetail | null
  messages: ChatMessage[]
  outbox: OutgoingMessage[]
  hasOlder: boolean
  loadingOlder: boolean
  typing: boolean
  /** Why nothing could be loaded. */
  error: unknown
}

const EMPTY: FeedState = { detail: null, messages: [], outbox: [], hasOlder: false, loadingOlder: false, typing: false, error: null }
const SYNC_MS = 30_000
const TYPING_MS = 5_000

/**
 * The open conversation. Messages are kept by number (seq) and only an unbroken run is shown: one that arrives after a gap waits
 * until `sync` has loaded what is missing. Every message carries an id made here; sending again uses the same one, so the store
 * saves it once, and its answer and its event are one bubble.
 */
export class ConversationFeed {
  state: FeedState = EMPTY
  private readonly id: number
  private readonly line: ChatLine
  private subscribers = new Set<() => void>()
  private received = new Map<number, ChatMessage>()
  private syncing = false
  private again = false
  private open = true
  private sending: Promise<void> = Promise.resolve()
  private typingTimer: ReturnType<typeof setTimeout> | undefined
  private typedOn = 0
  private stop: (() => void)[] = []

  constructor(id: number, line: ChatLine) {
    this.id = id
    this.line = line
    const onFocus = () => {
      if (!document.hidden) void this.sync()
    }
    document.addEventListener("visibilitychange", onFocus)
    const timer = setInterval(onFocus, SYNC_MS)
    this.stop = [
      () => document.removeEventListener("visibilitychange", onFocus),
      () => clearInterval(timer),
      line.listen((event, payload) => {
        if (event === "up" || event === "ResyncRequested") void this.sync()
        else if (event === "down") this.set({ typing: false })
        else if (payload && "conversationId" in payload && payload.conversationId === id) this.onEvent(event, payload)
      }),
    ]
    void this.sync()
  }

  close() {
    this.open = false
    this.stop.forEach((x) => x())
    clearTimeout(this.typingTimer)
    this.stopTyping()
    this.line.send("LeaveConversation", this.id)
  }

  subscribe = (subscriber: () => void) => {
    this.subscribers.add(subscriber)
    return () => void this.subscribers.delete(subscriber)
  }

  snapshot = () => this.state

  private set(change: Partial<FeedState>) {
    if (!this.open) return
    this.state = { ...this.state, ...change }
    this.subscribers.forEach((x) => x())
  }

  private onEvent(event: keyof LineEvents, payload: LineEvents[keyof LineEvents]) {
    if (event === "MessageReceived") {
      const message = payload as ChatMessage
      if (message.senderKind === CUSTOMER) this.showTyping(false)
      this.add([message])
      // The first answer is part of what is shown about the conversation.
      if (message.seq > this.lastSeq() || (message.senderKind !== CUSTOMER && !this.state.detail?.firstResponseOn)) void this.sync()
    } else if (event === "ConversationChanged") {
      void this.sync()
    } else if (event === "TypingChanged") {
      this.showTyping((payload as LineEvents["TypingChanged"]).isTyping)
    } else if (event === "ReadAdvanced" && this.state.detail) {
      const { readerKind, throughSeq } = payload as LineEvents["ReadAdvanced"]
      const field = readerKind === CUSTOMER ? "peerReadSeq" : "lastReadSeq"
      this.set({ detail: { ...this.state.detail, [field]: Math.max(this.state.detail[field], throughSeq) } })
    }
  }

  private showTyping(typing: boolean) {
    clearTimeout(this.typingTimer)
    if (typing !== this.state.typing) this.set({ typing })
    if (typing) this.typingTimer = setTimeout(() => this.set({ typing: false }), TYPING_MS)
  }

  private lastSeq = () => this.state.messages.at(-1)?.seq ?? 0

  private add(items: ChatMessage[], change: Partial<FeedState> = {}) {
    for (const message of items) this.received.set(message.seq, message)
    const mine = new Set(items.filter((x) => x.isMine).map((x) => x.clientMessageId))
    const outbox = mine.size ? this.state.outbox.filter((x) => !mine.has(x.clientMessageId)) : this.state.outbox
    // Before the first page is there, what arrives only waits.
    const first = change.hasOlder !== undefined ? Math.min(...items.map((x) => x.seq)) : this.state.messages[0]?.seq
    if (first === undefined) return
    const messages: ChatMessage[] = []
    for (let seq = first; this.received.has(seq); seq++) messages.push(this.received.get(seq)!)
    this.set({ ...change, outbox, messages })
  }

  /** Loads the conversation, or what came after the last message shown, page by page until nothing is missing. */
  async sync() {
    if (this.syncing) {
      this.again = true
      return
    }
    this.syncing = true
    const base = `/api/chat/conversations/${this.id}`
    try {
      do {
        this.again = false
        // First the address, then the past: what arrives in between is kept.
        if (this.line.online) await this.line.call("JoinConversation", this.id)
        if (!this.state.messages.length) {
          const page = await api<MessagePage>(`${base}/messages`)
          this.add(page.items, { hasOlder: page.hasMore })
        }
        for (let more = true; more; ) {
          const page = await api<MessagePage>(`${base}/messages?afterSeq=${this.lastSeq()}&limit=100`)
          if (page.items.length) this.add(page.items)
          more = page.hasMore && page.items.length > 0
        }
        this.set({ detail: await api<ConversationDetail>(base), error: null })
      } while (this.again && this.open)
    } catch (error) {
      // What is on screen stays while the server is away; not when it may not be seen any more.
      if (isGone(error)) this.set({ ...EMPTY, error })
      else if (!this.state.detail || isChatOff(error)) this.set({ error })
    } finally {
      this.syncing = false
    }
  }

  async loadOlder() {
    const first = this.state.messages[0]?.seq
    if (!first || !this.state.hasOlder || this.state.loadingOlder) return
    this.set({ loadingOlder: true })
    try {
      const page = await api<MessagePage>(`/api/chat/conversations/${this.id}/messages?beforeSeq=${first}`)
      this.add(page.items, { hasOlder: page.hasMore })
    } finally {
      this.set({ loadingOlder: false })
    }
  }

  /** Only for whoever is in charge, and only forward. */
  async markRead(throughSeq: number) {
    const detail = this.state.detail
    if (!detail?.canWrite || throughSeq <= detail.lastReadSeq) return
    const unread = this.state.messages.some((m) => m.senderKind === CUSTOMER && m.seq > detail.lastReadSeq && m.seq <= throughSeq)
    if (!unread) return
    this.set({ detail: { ...detail, lastReadSeq: throughSeq } })
    try {
      await (this.line.online
        ? this.line.call("MarkRead", this.id, throughSeq)
        : api(`/api/chat/conversations/${this.id}/read`, { method: "POST", json: { throughSeq } }))
    } catch {
      if (this.state.detail) this.set({ detail: { ...this.state.detail, lastReadSeq: detail.lastReadSeq } })
    }
  }

  typing() {
    if (Date.now() - this.typedOn < 3_000) return
    this.typedOn = Date.now()
    this.line.send("Typing", this.id, true)
  }

  stopTyping() {
    if (Date.now() - this.typedOn < TYPING_MS) this.line.send("Typing", this.id, false)
    this.typedOn = 0
  }

  send(text: string) {
    const item: OutgoingMessage = { clientMessageId: uuid(), text, state: "sending", error: "" }
    this.typedOn = 0
    this.set({ outbox: [...this.state.outbox, item] })
    this.deliver(item)
  }

  retry(item: OutgoingMessage) {
    this.change(item.clientMessageId, { state: "sending", error: "" })
    this.deliver(item)
  }

  discard(item: OutgoingMessage) {
    this.set({ outbox: this.state.outbox.filter((x) => x.clientMessageId !== item.clientMessageId) })
  }

  private change(clientMessageId: string, change: Partial<OutgoingMessage>) {
    this.set({ outbox: this.state.outbox.map((x) => (x.clientMessageId === clientMessageId ? { ...x, ...change } : x)) })
  }

  /** One after the other, so that they arrive in the order they were written. */
  private deliver({ clientMessageId, text }: OutgoingMessage) {
    this.sending = this.sending.then(async () => {
      const input = { clientMessageId, type: 1, text }
      try {
        let message: ChatMessage
        try {
          message = await this.line.call<ChatMessage>("SendMessage", this.id, input)
        } catch (error) {
          // Refused is refused. Without an answer it may or may not be saved: the same id makes asking again safe.
          if (error instanceof ApiError && error.code) throw error
          message = await api<ChatMessage>(`/api/chat/conversations/${this.id}/messages`, { method: "POST", json: input })
        }
        this.add([message])
        if (message.seq > this.lastSeq()) void this.sync()
      } catch (error) {
        this.change(clientMessageId, { state: "failed", error: error instanceof Error ? error.message : "" })
        if (!isUnreachable(error)) void this.sync()
      }
    })
  }
}
