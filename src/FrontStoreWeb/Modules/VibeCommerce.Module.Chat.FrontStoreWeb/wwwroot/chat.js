/*
  Live chat of the shop (view component ChatWidget, its texts and addresses in #chat-data). Everything is loaded and can be sent
  over HTTP (/api/chat); the live connection (/api/chat/hub, SignalR, loaded only when it is needed) makes it arrive at once.

  - Messages are kept by their number (seq). Only an unbroken run is shown: one that arrives after a gap waits until what is
    missing has been loaded (sync).
  - Every message carries an id made here. Sending again uses the same one, so the store saves it once; the answer and the
    event of the same message end up as one bubble.
  - What was not sent and the open conversation survive the next page (sessionStorage) and are dropped when somebody else uses
    the browser (summary.viewer).
  - [data-chat-ask="product|order"] (view component ChatAsk) opens the panel with that product or order attached.
*/
(() => {
    'use strict';

    const source = document.getElementById('chat-data');
    if (!source) { return; }

    const config = JSON.parse(source.textContent);
    const STORE = 'vibe.chat';
    const CLOSED = 50;
    const CUSTOMER = 1;
    const TYPES = { text: 1, product: 2, order: 3 };
    const SYNC_EVERY = 30_000;
    const language = document.documentElement.lang || undefined;
    const timeFormat = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit' });
    const dayFormat = new Intl.DateTimeFormat(language, { day: '2-digit', month: '2-digit', year: 'numeric' });
    const coversPage = () => window.matchMedia('(max-width: 639px)').matches;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    // crypto.randomUUID only exists on https and localhost.
    const uuid = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
        (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));

    /** Refused by the store (code, message), or no answer at all (code null). */
    class ChatError extends Error {
        constructor(code, message) {
            super(message);
            this.code = code;
        }
    }

    async function api(path, method, json) {
        let response;
        try {
            response = await window.vibeUi.request(config.api + path, { method, json });
        } catch {
            throw new ChatError(null, '');
        }

        const body = await response.json().catch(() => null);
        if (!response.ok || !body) {
            throw new ChatError(body?.code ?? null, body?.code ? body.error : '');
        }

        return body;
    }

    // ---------- Live connection ----------
    let library = null;
    const loadLibrary = () => (library ??= new Promise((resolve, reject) => {
        const script = Object.assign(document.createElement('script'), { src: config.library, onload: resolve, onerror: reject });
        document.head.append(script);
    }).catch((error) => {
        library = null;
        throw error;
    }));

    /** Keeps one connection open, however often it breaks. Handlers: on[event](payload), up(), down(). */
    function liveConnection(on) {
        let hub = null;
        let wanted = false;
        let running = false;

        async function run() {
            running = true;
            for (let attempt = 0; wanted; attempt++) {
                try {
                    await loadLibrary();
                    const { HubConnectionBuilder, HttpTransportType, LogLevel } = window.signalR;
                    const connection = new HubConnectionBuilder()
                        .withUrl(config.hub, { transport: HttpTransportType.WebSockets, skipNegotiation: true })
                        .configureLogging(LogLevel.None)
                        .build();
                    for (const event of ['MessageReceived', 'ConversationChanged', 'ReadAdvanced', 'TypingChanged', 'AccessRevoked', 'ResyncRequested']) {
                        connection.on(event, (payload) => on[event](payload));
                    }

                    const ended = new Promise((resolve) => connection.onclose(resolve));
                    await connection.start();
                    if (!wanted) {
                        await connection.stop();
                        break;
                    }

                    hub = connection;
                    attempt = 0;
                    on.up();
                    await ended;
                } catch {
                    // Not reachable now: again below.
                }

                hub = null;
                if (wanted) {
                    on.down(attempt);
                    await wait(Math.min(30_000, 1_000 * 2 ** attempt) * (0.75 + Math.random() / 2));
                }
            }

            running = false;
        }

        return {
            get online() { return hub !== null; },
            start() {
                wanted = true;
                if (!running) { run(); }
            },
            stop() {
                wanted = false;
                hub?.stop();
            },
            /** A refusal becomes a ChatError with its code; anything else one without. */
            async call(method, ...args) {
                if (!hub) { throw new ChatError(null, ''); }
                try {
                    return await hub.invoke(method, ...args);
                } catch (error) {
                    const refusal = /HubException: ([a-z-]+): (.+)$/s.exec(error?.message ?? '');
                    throw new ChatError(refusal?.[1] ?? null, config.errors[refusal?.[1]] ?? '');
                }
            },
            send(method, ...args) { hub?.send(method, ...args).catch(() => {}); }
        };
    }

    document.addEventListener('alpine:init', () => window.Alpine.data('chatWidget', () => {
        let live = null;
        /** Messages of the open conversation by number, also those waiting for a gap to close. */
        let received = new Map();
        /** Counts openings: an answer for a conversation that is no longer shown is dropped. */
        let opening = 0;
        let syncing = false;
        let syncAgain = false;
        let sending = Promise.resolve();
        let typingUntil = 0;
        let typedOn = 0;
        let summaryTimer = 0;
        let drafts = {};
        let quiet = false;

        return {
            text: config.text,
            status: config.status,
            off: false,
            open: false,
            view: 'chat',
            /** There is somebody to have conversations: an account, or a guest who did something in the shop. */
            known: config.isKnown,
            viewer: '',
            unread: 0,
            offline: false,
            aside: false,

            list: [],
            listCursor: null,
            listLoading: false,
            listFailed: false,

            /** null = a new conversation that starts with the first message. */
            id: null,
            current: null,
            messages: [],
            hasOlder: false,
            loading: false,
            loadingOlder: false,
            loadFailed: false,
            typing: false,
            newBelow: false,

            /** Written here but not known to be saved: { clientMessageId, clientRequestId, conversationId, type, referenceId, card, text, state, error }. */
            outbox: [],
            starting: false,
            draft: '',
            card: null,

            // ---------- What is shown ----------
            get closed() { return this.current?.status === CLOSED; },

            get subtitle() {
                const c = this.current;
                if (!c) { return this.id ? '' : this.text.newConversation; }
                if (c.status === CLOSED) { return this.status[CLOSED]; }
                return { 10: this.text.waiting, 20: this.text.agent.replace('{0}', c.agentName || this.text.shop), 30: this.text.pending, 40: this.text.resolved }[c.status] ?? '';
            },

            get rows() {
                let day = '';
                let sender = '';
                const seen = this.current?.peerReadSeq ?? 0;
                const lastMine = this.messages.findLast((m) => m.isMine)?.seq;
                const rows = this.messages.map((m) => {
                    const date = new Date(m.createdOn);
                    const itsDay = this.dayOf(date);
                    const itsSender = m.isMine ? '' : m.senderDisplayName || this.text.shop;
                    const row = {
                        key: m.clientMessageId, seq: m.seq, isMine: m.isMine, text: m.text, card: this.cardOf(m.type, m.context), createdOn: m.createdOn,
                        time: timeFormat.format(date), day: itsDay === day ? '' : itsDay, sender: itsSender === sender && itsDay === day ? '' : itsSender, state: 'saved',
                        note: m.seq === lastMine ? (m.seq <= seen ? this.text.seen : this.text.sent) : ''
                    };
                    day = itsDay;
                    sender = itsSender;
                    return row;
                });
                for (const item of this.outbox.filter((x) => x.conversationId === this.id)) {
                    rows.push({
                        key: item.clientMessageId, seq: null, isMine: true, text: item.text, card: item.card && { ...item.card, href: null, note: '' }, createdOn: null, time: '', day: '',
                        sender: '', state: item.state, note: item.state === 'sending' ? this.text.sending : `${this.text.failed} ${item.error}`.trim()
                    });
                }
                return rows;
            },

            dayOf(date) {
                const day = dayFormat.format(date);
                return day === dayFormat.format(new Date()) ? this.text.today : day;
            },

            when(value) {
                const date = new Date(value);
                const day = this.dayOf(date);
                return day === this.text.today ? timeFormat.format(date) : day;
            },

            cardOf(type, context) {
                if (!context) { return null; }
                return type === TYPES.order
                    ? { title: context.title, imageUrl: null, note: config.orderStatus[context.orderStatus] ?? '', href: `${config.home}user/orders/${context.referenceId}` }
                    : { title: context.title, imageUrl: context.imageUrl, note: '', href: config.home + encodeURIComponent(context.slug ?? '') };
            },

            // ---------- Start ----------
            async init() {
                const stored = this.restore();
                live = liveConnection({
                    up: () => {
                        this.offline = false;
                        this.refreshSummary();
                        this.sync();
                    },
                    down: (attempt) => {
                        this.typing = false;
                        // One short break is nobody's business. The summary tells whether chat was turned off.
                        this.offline = attempt > 0;
                        this.refreshSummary();
                    },
                    MessageReceived: (message) => this.onMessage(message),
                    ConversationChanged: ({ conversationId }) => {
                        if (conversationId === this.id) { this.sync(); }
                        this.refreshSoon();
                    },
                    ReadAdvanced: (e) => this.onRead(e),
                    TypingChanged: ({ conversationId, isTyping }) => {
                        if (conversationId === this.id) { this.showTyping(isTyping); }
                    },
                    AccessRevoked: ({ conversationId }) => this.forget(conversationId),
                    ResyncRequested: () => {
                        this.refreshSummary();
                        this.sync();
                    }
                });

                document.addEventListener('click', (e) => {
                    const ask = e.target.closest('[data-chat-ask]');
                    if (ask) { this.ask(ask.dataset); }
                });
                document.addEventListener('visibilitychange', () => {
                    if (document.hidden) { return; }
                    this.refreshSummary();
                    this.sync();
                });
                window.addEventListener('online', () => this.sync());
                // A page brought back by the Back button: somebody else may be signed in by now.
                window.addEventListener('pageshow', (e) => {
                    if (e.persisted) { this.refreshSummary(); }
                });
                window.addEventListener('pagehide', () => this.save());
                setInterval(() => {
                    if (this.open && !document.hidden) { this.sync(); }
                }, SYNC_EVERY);
                const overlap = () => requestAnimationFrame(() => this.stepAside());
                window.addEventListener('scroll', overlap, { passive: true });
                window.addEventListener('resize', overlap);
                overlap();

                await this.refreshSummary();
                if (stored && !this.off && (!stored.viewer || stored.viewer === this.viewer)) {
                    drafts = stored.drafts ?? {};
                    // Whatever was on its way when the page went may have arrived: sending again with the same id is safe.
                    this.outbox = (stored.outbox ?? []).map((x) => ({ ...x, state: 'failed' }));
                    this.card = stored.card ?? null;
                    // Not over the page the shopper just asked for, and never taking the focus away from it.
                    if (stored.open && !coversPage()) {
                        this.open = true;
                        quiet = true;
                        await this.show(stored.id, stored.view);
                        quiet = false;
                    }
                }
            },

            restore() {
                try {
                    return JSON.parse(sessionStorage.getItem(STORE));
                } catch {
                    return null;
                }
            },

            save() {
                this.keepDraft();
                const empty = !this.open && !this.outbox.length && !this.card && !Object.values(drafts).some(Boolean);
                try {
                    if (empty || this.off) {
                        sessionStorage.removeItem(STORE);
                    } else {
                        sessionStorage.setItem(STORE, JSON.stringify({ viewer: this.viewer, open: this.open, id: this.id, view: this.view, drafts, card: this.card, outbox: this.outbox }));
                    }
                } catch {
                    // Storage is off or full: the next page starts without it.
                }
            },

            keepDraft() { drafts[this.id ?? 'new'] = this.draft; },

            /** Unread messages and who is asking. Nobody is asked about before there is a guest or an account. */
            async refreshSummary() {
                if (!this.known || this.off) { return; }
                try {
                    const summary = await api('/summary');
                    if (this.viewer && summary.viewer !== this.viewer) { this.reset(); }
                    this.viewer = summary.viewer;
                    this.unread = summary.unreadCount;
                    if (summary.viewer && (summary.hasOpen || this.open)) { live.start(); }
                } catch (error) {
                    this.check(error);
                }
            },

            refreshSoon() {
                clearTimeout(summaryTimer);
                summaryTimer = setTimeout(() => {
                    this.refreshSummary();
                    if (this.open && this.view === 'list') { this.loadList(); }
                }, 300);
            },

            /** Live chat was turned off: nothing of it stays on the page. */
            check(error) {
                if (error.code !== 'chat-disabled') { return; }
                this.off = true;
                this.open = false;
                live.stop();
                document.querySelectorAll('[data-chat-ask]').forEach((x) => { x.hidden = true; });
                sessionStorage.removeItem(STORE);
            },

            reset() {
                live.stop();
                opening++;
                drafts = {};
                received = new Map();
                Object.assign(this, { open: false, view: 'chat', list: [], listCursor: null, id: null, current: null, messages: [], hasOlder: false, outbox: [], draft: '', card: null, typing: false, newBelow: false });
                sessionStorage.removeItem(STORE);
            },

            // ---------- Panel ----------
            async openPanel() {
                this.open = true;
                this.focusInput();
                if (this.id) {
                    this.sync();
                    this.$nextTick(() => this.toBottom());
                    return;
                }

                await this.show(null, 'chat');
            },

            /** Shows the conversation that was open, else the newest that is not closed, else a new one. */
            async show(id, view) {
                if (view === 'list') {
                    this.id = id;
                    await this.showList();
                } else if (id) {
                    await this.openConversation(id);
                } else {
                    const run = ++opening;
                    await this.loadList();
                    if (run !== opening) { return; }
                    const going = this.list.find((x) => x.status !== CLOSED);
                    await (going && !drafts.new && !this.outbox.some((x) => !x.conversationId) ? this.openConversation(going.id) : this.startNew());
                }
            },

            close() {
                this.stopTyping();
                this.open = false;
                this.save();
                this.$nextTick(() => this.$refs.launcher.focus());
            },

            onKey(e) {
                if (e.key === 'Escape' && !e.isComposing) {
                    e.stopPropagation();
                    this.close();
                } else if (e.key === 'Tab' && coversPage()) {
                    // Keep the focus in the panel.
                    const stops = [...this.$refs.panel.querySelectorAll('button, a[href], textarea, [tabindex="0"]')].filter((x) => !x.disabled && x.offsetParent);
                    const edge = e.shiftKey ? stops[0] : stops.at(-1);
                    if (document.activeElement === edge) {
                        e.preventDefault();
                        (e.shiftKey ? stops.at(-1) : stops[0]).focus();
                    }
                }
            },

            focusInput() {
                if (!quiet) { this.$nextTick(() => this.$refs.input.focus({ preventScroll: true })); }
            },

            /** The button makes room when a button to buy with is under it. */
            stepAside() {
                const box = this.$refs.launcher?.getBoundingClientRect();
                if (!box?.width) { return; }
                this.aside = [...document.querySelectorAll('.btn-add-cart, .btn-order, button[type="submit"].ui-btn-primary')].some((x) => {
                    const other = x.getBoundingClientRect();
                    return other.width > 0 && !this.$root.contains(x) && other.left < box.right && other.right > box.left && other.top < box.bottom && other.bottom > box.top;
                });
            },

            async ask(data) {
                const card = { type: TYPES[data.chatAsk], referenceId: Number(data.chatId), title: data.chatTitle, imageUrl: data.chatImage || null };
                if (!this.open || this.view !== 'chat') {
                    this.view = 'chat';
                    await this.openPanel();
                }

                if (this.closed) { this.startNew(); }
                this.card = card;
                this.focusInput();
            },

            // ---------- List ----------
            async showList() {
                this.keepDraft();
                this.view = 'list';
                this.typing = false;
                await this.loadList();
            },

            async loadList(more = false) {
                if (!this.known) { return; }
                this.listLoading = !more && !this.list.length;
                this.listFailed = false;
                try {
                    const page = await api(`/conversations${more ? `?cursor=${encodeURIComponent(this.listCursor)}` : ''}`);
                    this.list = more ? [...this.list, ...page.items.filter((x) => !this.list.some((y) => y.id === x.id))] : page.items;
                    this.listCursor = page.nextCursor;
                } catch (error) {
                    // Nobody yet: no conversations either.
                    this.listFailed = error.code !== 'chat-not-found';
                    this.check(error);
                } finally {
                    this.listLoading = false;
                }
            },

            // ---------- Conversation ----------
            startNew() {
                this.leave();
                this.id = null;
                this.current = null;
                this.draft = drafts.new ?? '';
                this.focusInput();
            },

            leave() {
                if (this.view === 'chat') { this.keepDraft(); }
                if (this.id) { live.send('LeaveConversation', this.id); }
                opening++;
                received = new Map();
                Object.assign(this, { view: 'chat', messages: [], hasOlder: false, loading: false, loadFailed: false, typing: false, newBelow: false });
            },

            async openConversation(id) {
                this.leave();
                const run = opening;
                this.id = id;
                this.current = null;
                this.draft = drafts[id] ?? '';
                this.loading = true;
                this.focusInput();
                live.start();
                try {
                    // First the address, then the past: what arrives in between is kept in `received`.
                    if (live.online) { await live.call('JoinConversation', id); }
                    const [page, conversation] = await Promise.all([api(`/conversations/${id}/messages`), api(`/conversations/${id}`)]);
                    if (run !== opening) { return; }
                    this.loading = false;
                    this.hasOlder = page.hasMore;
                    this.current = conversation;
                    this.add(page.items);
                    this.$nextTick(() => this.toBottom());
                    if (Math.max(...received.keys()) > page.lastSeq) { this.sync(); }
                } catch (error) {
                    if (run !== opening) { return; }
                    this.loading = false;
                    if (error.code === 'chat-not-found') {
                        this.forget(id);
                    } else {
                        this.loadFailed = true;
                        this.check(error);
                    }
                }
            },

            /** The conversation is not (or no longer) this shopper's to see. */
            forget(id) {
                delete drafts[id];
                this.list = this.list.filter((x) => x.id !== id);
                this.outbox = this.outbox.filter((x) => x.conversationId !== id);
                if (this.id === id) { this.startNew(); }
                this.refreshSoon();
            },

            add(items) {
                for (const message of items) { received.set(message.seq, message); }
                const ids = new Set(items.filter((x) => x.isMine).map((x) => x.clientMessageId));
                if (ids.size) { this.outbox = this.outbox.filter((x) => !ids.has(x.clientMessageId)); }
                if (this.loading || this.loadFailed) { return; }

                const shown = [];
                for (let seq = this.messages[0] ? Math.min(this.messages[0].seq, ...items.map((x) => x.seq)) : Math.min(...received.keys()); received.has(seq); seq++) {
                    shown.push(received.get(seq));
                }
                this.messages = shown;
            },

            /** Loads what came after the last message shown, page by page, until nothing is missing. */
            async sync() {
                if (!this.id || this.off || this.loading) { return; }
                if (this.loadFailed) { return this.openConversation(this.id); }
                if (syncing) {
                    syncAgain = true;
                    return;
                }

                syncing = true;
                const run = opening;
                const id = this.id;
                try {
                    do {
                        syncAgain = false;
                        if (live.online) { await live.call('JoinConversation', id); }
                        for (let more = true; more;) {
                            const page = await api(`/conversations/${id}/messages?afterSeq=${this.messages.at(-1)?.seq ?? 0}&limit=100`);
                            if (run !== opening) { return; }
                            if (page.items.length) { this.append(page.items); }
                            more = page.hasMore && page.items.length > 0;
                        }

                        const conversation = await api(`/conversations/${id}`);
                        if (run !== opening) { return; }
                        this.current = conversation;
                        this.markSeen();
                    } while (syncAgain);
                } catch (error) {
                    if (run === opening && error.code === 'chat-not-found') { this.forget(id); }
                    this.check(error);
                } finally {
                    syncing = false;
                    // Another conversation was opened meanwhile.
                    if (run !== opening) { this.sync(); }
                }
            },

            /** Adds new messages at the end and keeps the reader where they are, unless they were at the end. */
            append(items) {
                const log = this.$refs.log;
                const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
                const before = this.messages.at(-1)?.seq ?? 0;
                this.add(items);
                if ((this.messages.at(-1)?.seq ?? 0) <= before) { return; }
                if (atEnd || this.messages.at(-1).isMine) {
                    this.$nextTick(() => this.toBottom());
                } else {
                    this.newBelow = true;
                }
            },

            onMessage(message) {
                if (message.conversationId !== this.id) {
                    this.refreshSoon();
                    return;
                }

                if (!message.isMine) { this.typing = false; }
                this.append([message]);
                if (!this.loading && message.seq > (this.messages.at(-1)?.seq ?? 0)) { this.sync(); }
                this.refreshSoon();
            },

            async loadOlder() {
                const first = this.messages[0]?.seq;
                if (!this.hasOlder || this.loadingOlder || !first) { return; }
                this.loadingOlder = true;
                const run = opening;
                try {
                    const page = await api(`/conversations/${this.id}/messages?beforeSeq=${first}`);
                    if (run !== opening) { return; }
                    const log = this.$refs.log;
                    const fromEnd = log.scrollHeight - log.scrollTop;
                    this.hasOlder = page.hasMore;
                    this.loadingOlder = false;
                    this.add(page.items);
                    this.$nextTick(() => { log.scrollTop = log.scrollHeight - fromEnd; });
                } catch (error) {
                    this.check(error);
                } finally {
                    this.loadingOlder = false;
                }
            },

            onScroll() {
                const log = this.$refs.log;
                if (log.scrollTop < 60) { this.loadOlder(); }
                if (log.scrollHeight - log.scrollTop - log.clientHeight < 60) { this.newBelow = false; }
                this.markSeen();
            },

            toBottom() {
                const log = this.$refs.log;
                log.scrollTop = log.scrollHeight;
                this.newBelow = false;
                this.markSeen();
            },

            /** Marks the store's messages as read that are on the screen of somebody looking at it. */
            async markSeen() {
                const c = this.current;
                if (!c || !this.open || this.view !== 'chat' || document.hidden) { return; }
                await this.$nextTick();
                const end = this.$refs.log.getBoundingClientRect().bottom;
                const visible = [...this.$refs.log.querySelectorAll('[data-seq]')].filter((x) => x.getBoundingClientRect().top + 24 < end);
                const seen = Number(visible.at(-1)?.dataset.seq ?? 0);
                if (c !== this.current || !this.messages.some((m) => !m.isMine && m.seq > c.lastReadSeq && m.seq <= seen)) { return; }
                const before = c.lastReadSeq;
                c.lastReadSeq = seen;
                try {
                    await (live.online ? live.call('MarkRead', c.id, seen) : api(`/conversations/${c.id}/read`, 'POST', { throughSeq: seen }));
                    this.refreshSoon();
                } catch {
                    c.lastReadSeq = before;
                }
            },

            onRead({ conversationId, readerKind, throughSeq }) {
                const c = this.current;
                if (c?.id === conversationId) {
                    const field = readerKind === CUSTOMER ? 'lastReadSeq' : 'peerReadSeq';
                    c[field] = Math.max(c[field], throughSeq);
                }
                // Read in another tab.
                if (readerKind === CUSTOMER) { this.refreshSoon(); }
            },

            showTyping(isTyping) {
                clearTimeout(typingUntil);
                this.typing = isTyping;
                if (isTyping) {
                    typingUntil = setTimeout(() => { this.typing = false; }, 5_000);
                    const log = this.$refs.log;
                    if (log.scrollHeight - log.scrollTop - log.clientHeight < 60) { this.$nextTick(() => { log.scrollTop = log.scrollHeight; }); }
                }
            },

            // ---------- Writing ----------
            onEnter(e) {
                // While an input method is composing, Enter picks a word.
                if (e.shiftKey || e.isComposing || e.keyCode === 229) { return; }
                e.preventDefault();
                this.send();
            },

            onInput() {
                const input = this.$refs.input;
                input.style.height = 'auto';
                input.style.height = `${Math.min(input.scrollHeight + 2, 140)}px`;
                if (this.id && this.draft.trim() && Date.now() - typedOn > 3_000) {
                    typedOn = Date.now();
                    live.send('Typing', this.id, true);
                }
            },

            stopTyping() {
                if (this.id && Date.now() - typedOn < 5_000) {
                    typedOn = 0;
                    live.send('Typing', this.id, false);
                }
            },

            send() {
                const text = this.draft.trim();
                if (!text || this.starting || this.closed) { return; }
                this.outbox.push({
                    clientMessageId: uuid(), clientRequestId: this.id ? null : uuid(), conversationId: this.id, type: this.card?.type ?? TYPES.text,
                    referenceId: this.card?.referenceId ?? null, card: this.card, text, state: 'sending', error: ''
                });
                this.draft = '';
                this.card = null;
                typedOn = 0;
                this.$nextTick(() => {
                    this.onInput();
                    this.toBottom();
                });
                this.deliver(this.outbox.at(-1));
            },

            retry(key) {
                const item = this.outbox.find((x) => x.clientMessageId === key);
                if (!item) { return; }
                Object.assign(item, { state: 'sending', error: '' });
                this.deliver(item);
            },

            discard(key) { this.outbox = this.outbox.filter((x) => x.clientMessageId !== key); },

            /** One after the other, so that they arrive in the order they were written. */
            deliver(item) {
                if (!item.conversationId) { this.starting = true; }
                sending = sending.then(async () => {
                    try {
                        const input = { clientMessageId: item.clientMessageId, type: item.type, text: item.text, referenceId: item.referenceId };
                        await (item.conversationId ? this.post(item.conversationId, input) : this.begin(item.clientRequestId, input));
                    } catch (error) {
                        // Object again: the list may have been rebuilt meanwhile.
                        const failed = this.outbox.find((x) => x.clientMessageId === item.clientMessageId);
                        if (failed) { Object.assign(failed, { state: 'failed', error: error.message }); }
                        if (error.code === 'chat-closed' || error.code === 'chat-not-found') { this.sync(); }
                        this.check(error);
                    } finally {
                        if (!item.conversationId) { this.starting = false; }
                    }
                });
            },

            async post(id, input) {
                let message;
                try {
                    message = await live.call('SendMessage', id, input);
                } catch (error) {
                    // Refused is refused. Without an answer it may or may not be saved: the same id makes asking again safe.
                    if (error.code) { throw error; }
                    message = await api(`/conversations/${id}/messages`, 'POST', input);
                }

                if (this.id === id) {
                    this.append([message]);
                    if (message.seq > (this.messages.at(-1)?.seq ?? 0)) { this.sync(); }
                }
                this.outbox = this.outbox.filter((x) => x.clientMessageId !== input.clientMessageId);
            },

            async begin(clientRequestId, firstMessage) {
                const { conversation, message } = await api('/conversations', 'POST', { clientRequestId, firstMessage });
                this.known = true;
                this.outbox = this.outbox.filter((x) => x.clientMessageId !== firstMessage.clientMessageId);
                delete drafts.new;
                if (this.id === null) {
                    opening++;
                    received = new Map();
                    this.id = conversation.id;
                    this.messages = [];
                    this.hasOlder = false;
                    this.current = conversation;
                    this.add([message]);
                    this.$nextTick(() => this.toBottom());
                }

                await this.refreshSummary();
                live.start();
                this.save();
            }
        };
    }));
})();
