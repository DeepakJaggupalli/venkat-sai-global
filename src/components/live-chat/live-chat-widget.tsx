"use client";

import { MessageCircle, Send, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { isSystemLine, LIVE_CHAT_API_PATH, LIVE_CHAT_CLOSE_API_PATH, type LiveChatAvailability } from "@/modules/live-chat/rules";
import type { ChatApiErrorCode, LiveChatClientConfig, LiveChatLabels, VisitorChatMessage, VisitorChatState } from "@/modules/live-chat/types";

/**
 * Website chat button and window. The window is a labelled modal dialog (focus kept inside, Esc closes, focus goes
 * back to the button). It polls for new messages every `pollSeconds` only while it is open and the tab is visible;
 * new office messages are announced politely. Staff write every reply. No analytics events.
 */

type Chat = NonNullable<VisitorChatState["chat"]>;

const FIELD_ERRORS: Record<string, keyof LiveChatLabels> = { message: "errMessage", name: "errName", phone: "errPhone", consent: "errConsent" };
const CODE_ERRORS: Record<ChatApiErrorCode, keyof LiveChatLabels> = {
  off: "errOff",
  cross_site: "errGeneric",
  invalid: "errGeneric",
  rate_limited: "errRateLimited",
  closed: "errClosed",
  ended: "errEnded",
  generic: "errGeneric",
};

const LINK = "font-medium text-teal-strong underline underline-offset-4";

function withFrom(href: string, path: string): string {
  return `${href}${href.includes("?") ? "&" : "?"}from=${encodeURIComponent(path)}`;
}

export function LiveChatWidget({ config }: { config: LiveChatClientConfig }) {
  const { labels } = config;
  const pathname = usePathname();
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [availability, setAvailability] = useState<LiveChatAvailability | null>(null);
  const [chat, setChat] = useState<Omit<Chat, "messages"> | null>(null);
  const [messages, setMessages] = useState<VisitorChatMessage[]>([]);
  const [startNew, setStartNew] = useState(false);
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [consent, setConsent] = useState(false);
  const [announce, setAnnounce] = useState("");
  const cursor = useRef<string | null>(null);
  const code = useRef<string | null>(null);
  const loaded = useRef(false);
  const knownIds = useRef<Set<string>>(new Set());
  const listRef = useRef<HTMLDivElement>(null);

  const load = useCallback(
    async (reset = false) => {
      if (reset) {
        cursor.current = null;
        code.current = null;
      }
      const url = cursor.current ? `${LIVE_CHAT_API_PATH}?after=${encodeURIComponent(cursor.current)}` : LIVE_CHAT_API_PATH;
      try {
        const res = await fetch(url, { cache: "no-store", credentials: "same-origin" });
        if (res.status === 404) {
          setError({ text: labels.errOff });
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as VisitorChatState;
        setAvailability(data.availability);
        if (!data.chat) {
          setChat(null);
          setMessages([]);
          cursor.current = null;
          code.current = null;
          return;
        }
        const { messages: incoming, ...meta } = data.chat;
        const sameChat = code.current === meta.code;
        if (!sameChat) knownIds.current = new Set();
        // The cursor is a time, so the last message can come back once more: only lines not seen yet count as new.
        const fresh = incoming.filter((m) => !knownIds.current.has(m.id));
        for (const m of fresh) knownIds.current.add(m.id);
        if (sameChat && loaded.current) {
          const last = fresh.filter((m) => m.sender === "staff").at(-1);
          if (last) setAnnounce(labels.newMessage.replace("{text}", last.body));
        }
        setMessages((prev) => (sameChat ? [...prev, ...fresh] : fresh));
        setChat(meta);
        code.current = meta.code;
        cursor.current = data.cursor;
        loaded.current = true;
      } catch {
        // Offline or a network hiccup: the next poll tries again.
      }
    },
    [labels.errOff, labels.newMessage],
  );

  // Load when the window opens.
  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) void load();
  }

  // Poll only while the window is open, the chat is active and the tab is visible.
  const active = chat !== null && chat.status !== "closed";
  useEffect(() => {
    if (!open || !active) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, config.pollSeconds * 1000);
    return () => window.clearInterval(id);
  }, [open, active, load, config.pollSeconds]);

  // Keep the newest message in view.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function post(url: string, body?: unknown): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        credentials: "same-origin",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok) return true;
      const data = (await res.json().catch(() => ({}))) as { error?: ChatApiErrorCode; field?: string };
      const fieldKey = data.field ? FIELD_ERRORS[data.field] : undefined;
      setError(fieldKey ? { text: labels[fieldKey], field: data.field } : { text: labels[CODE_ERRORS[data.error ?? "generic"] ?? "errGeneric"] });
      if (data.error === "ended") await load();
      return false;
    } catch {
      setError({ text: labels.errGeneric });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function onStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const phone = String(form.get("phone") ?? "").trim();
    const ok = await post(LIVE_CHAT_API_PATH, {
      action: "start",
      message: String(form.get("message") ?? ""),
      name: String(form.get("name") ?? ""),
      phone: consent && phone ? phone : undefined,
      consent,
      locale: config.locale,
      pagePath: pathname,
    });
    if (!ok) return;
    setStartNew(false);
    setConsent(false);
    setDraft("");
    await load(true);
  }

  async function onSend(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!draft.trim() || busy) return;
    if (await post(LIVE_CHAT_API_PATH, { action: "send", message: draft })) {
      setDraft("");
      await load();
    }
  }

  async function onEnd() {
    if (await post(LIVE_CHAT_CLOSE_API_PATH)) await load();
  }

  const showConversation = chat !== null && !startNew;
  const offerHelp = config.offerOfflineHelp && availability !== null && availability !== "online";
  const statusText =
    availability === "online" ? labels.online : availability === "away" ? (config.offerOfflineHelp ? labels.away : labels.awayNoHelp) : availability === "closed" ? (config.offerOfflineHelp ? labels.closed : labels.closedNoHelp) : labels.loading;
  const canStart = availability !== null && availability !== "closed";
  const errorId = `${uid}-error`;
  const fieldError = (field: string) => (error?.field === field ? errorId : undefined);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Trigger asChild>
        <button
          type="button"
          className={cn(
            "fixed right-[max(1rem,env(safe-area-inset-right))] z-40 inline-flex size-12 items-center justify-center gap-2 rounded-full bg-navy text-sm font-medium text-white shadow-[0_1px_2px_rgb(10_10_11/0.08),0_8px_24px_rgb(10_10_11/0.16)] transition-shadow duration-150 hover:shadow-[0_1px_2px_rgb(10_10_11/0.1),0_12px_28px_rgb(10_10_11/0.2)] focus-visible:outline-offset-4 sm:w-auto sm:px-4 print:hidden",
            config.aboveWhatsapp ? "bottom-[calc(max(1rem,env(safe-area-inset-bottom))+3.75rem)]" : "bottom-[max(1rem,env(safe-area-inset-bottom))]",
          )}
          data-testid="live-chat-button"
        >
          <MessageCircle className="size-5" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">{labels.open}</span>
        </button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          className="fixed inset-x-2 bottom-2 z-50 flex max-h-[calc(100dvh-1rem)] flex-col overflow-hidden rounded-2xl border border-border bg-background text-foreground shadow-[0_12px_40px_rgb(10_10_11/0.22)] focus:outline-none sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-h-[min(42rem,calc(100dvh-2rem))] sm:w-[24rem] print:hidden"
          data-testid="live-chat-window"
        >
          <header className="flex items-start justify-between gap-3 border-b border-border bg-navy px-4 py-3 text-white">
            <div className="min-w-0 space-y-1">
              <DialogPrimitive.Title className="font-heading text-base font-semibold">{labels.title}</DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-xs text-white/85">{labels.people}</DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close asChild>
              <Button type="button" variant="ghost" size="icon-sm" className="shrink-0 text-white hover:bg-white/15 hover:text-white">
                <X aria-hidden="true" />
                <span className="sr-only">{labels.close}</span>
              </Button>
            </DialogPrimitive.Close>
          </header>

          <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
            <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
              <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", availability === "online" ? "bg-success" : "bg-muted-foreground/50")} />
              {statusText}
            </p>
            <p className="rounded-xl bg-surface-subtle px-3 py-2 text-sm">{labels.greeting}</p>

            {offerHelp ? (
              <section aria-labelledby={`${uid}-offline`} className="space-y-2 rounded-xl border border-border p-3 text-sm">
                <h3 id={`${uid}-offline`} className="font-medium">
                  {labels.offlineTitle}
                </h3>
                <ul className="space-y-1.5">
                  <li>
                    <a href={config.whatsappHref} target="_blank" rel="noopener noreferrer" className={LINK}>
                      {labels.whatsapp}
                      <span className="sr-only"> {labels.newTab}</span>
                    </a>
                  </li>
                  {config.callbackHref ? (
                    <li>
                      <a href={withFrom(config.callbackHref, pathname)} className={LINK}>
                        {labels.callback}
                      </a>
                    </li>
                  ) : null}
                  {config.hoursHref && availability === "closed" ? (
                    <li>
                      <a href={config.hoursHref} className={LINK}>
                        {labels.hours}
                      </a>
                    </li>
                  ) : null}
                </ul>
              </section>
            ) : null}

            {showConversation ? (
              <ol className="space-y-2" aria-label={labels.conversation}>
                {messages.map((m) => (
                  <ChatLine key={m.id} message={m} config={config} pathname={pathname} />
                ))}
              </ol>
            ) : null}
            {showConversation && chat.status === "waiting" ? <p className="text-xs text-muted-foreground">{labels.waiting}</p> : null}
            {showConversation && chat.status === "closed" ? (
              <div className="space-y-2 text-sm">
                <p className="font-medium">{labels.ended}</p>
                {canStart ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => setStartNew(true)}>
                    {labels.newChat}
                  </Button>
                ) : null}
              </div>
            ) : null}
            <p className="sr-only" aria-live="polite">
              {announce}
            </p>
          </div>

          <div className="space-y-2 border-t border-border px-4 py-3">
            {error ? (
              <p id={errorId} role="alert" className="text-sm text-danger-strong">
                {error.text}
              </p>
            ) : null}

            {showConversation && active ? (
              <form onSubmit={onSend} className="space-y-2">
                <Label htmlFor={`${uid}-draft`} className="sr-only">
                  {labels.composer}
                </Label>
                <Textarea
                  id={`${uid}-draft`}
                  rows={2}
                  value={draft}
                  maxLength={config.messageMax}
                  placeholder={labels.composer}
                  aria-describedby={`${uid}-counter`}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                      e.preventDefault();
                      void onSend();
                    }
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p id={`${uid}-counter`} className="text-xs text-muted-foreground">
                    {labels.counter.replace("{count}", String(draft.length))}
                  </p>
                  <div className="flex gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => void onEnd()} disabled={busy}>
                      {labels.end}
                    </Button>
                    <Button type="submit" size="sm" disabled={busy || !draft.trim()}>
                      <Send aria-hidden="true" />
                      {busy ? labels.sending : labels.send}
                    </Button>
                  </div>
                </div>
              </form>
            ) : null}

            {!showConversation && canStart ? (
              <form onSubmit={onStart} className="space-y-2" noValidate>
                <div className="space-y-1">
                  <Label htmlFor={`${uid}-message`}>{labels.message}</Label>
                  <Textarea
                    id={`${uid}-message`}
                    name="message"
                    rows={3}
                    required
                    value={draft}
                    maxLength={config.messageMax}
                    aria-invalid={error?.field === "message" || undefined}
                    aria-describedby={[`${uid}-counter-start`, fieldError("message")].filter(Boolean).join(" ")}
                    onChange={(e) => setDraft(e.target.value)}
                  />
                  <p id={`${uid}-counter-start`} className="text-xs text-muted-foreground">
                    {labels.counter.replace("{count}", String(draft.length))}
                  </p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor={`${uid}-name`}>{labels.name}</Label>
                  <Input id={`${uid}-name`} name="name" autoComplete="given-name" maxLength={config.nameMax} aria-invalid={error?.field === "name" || undefined} aria-describedby={fieldError("name")} />
                </div>
                <div className="flex items-start gap-2">
                  <Checkbox id={`${uid}-consent`} checked={consent} onCheckedChange={(v) => setConsent(v === true)} aria-invalid={error?.field === "consent" || undefined} aria-describedby={fieldError("consent")} className="mt-0.5" />
                  <Label htmlFor={`${uid}-consent`} className="text-xs leading-snug font-normal">
                    {labels.consent}
                  </Label>
                </div>
                {consent ? (
                  <div className="space-y-1">
                    <Label htmlFor={`${uid}-phone`}>{labels.phone}</Label>
                    <Input
                      id={`${uid}-phone`}
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      maxLength={20}
                      aria-invalid={error?.field === "phone" || undefined}
                      aria-describedby={[`${uid}-phone-hint`, fieldError("phone")].filter(Boolean).join(" ")}
                    />
                    <p id={`${uid}-phone-hint`} className="text-xs text-muted-foreground">
                      {labels.phoneHint}
                    </p>
                  </div>
                ) : null}
                <Button type="submit" size="sm" className="w-full" disabled={busy || !draft.trim()}>
                  {busy ? labels.sending : labels.start}
                </Button>
              </form>
            ) : null}

            <p className="text-xs text-muted-foreground">
              {labels.privacy}{" "}
              <a href={config.privacyHref} className={LINK}>
                {labels.privacyLink}
              </a>
            </p>
            <p className="text-xs font-medium text-foreground">{labels.noFee}</p>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** One line: the visitor's own messages on the right, the office's on the left, fixed system lines centred. */
function ChatLine({ message, config, pathname }: { message: VisitorChatMessage; config: LiveChatClientConfig; pathname: string }) {
  const { labels } = config;
  const time = new Date(message.at).toLocaleTimeString(`${config.locale}-IN`, { hour: "2-digit", minute: "2-digit" });
  if (message.sender === "system") {
    if (!isSystemLine(message.body)) return null;
    const line = message.body;
    return (
      <li className="space-y-1 text-center text-xs text-muted-foreground">
        <p>{labels[line]}</p>
        {line === "suggest_whatsapp" ? (
          <a href={config.whatsappHref} target="_blank" rel="noopener noreferrer" className={LINK}>
            {labels.whatsapp}
            <span className="sr-only"> {labels.newTab}</span>
          </a>
        ) : null}
        {line === "suggest_call_back" && config.callbackHref ? (
          <a href={withFrom(config.callbackHref, pathname)} className={LINK}>
            {labels.callback}
          </a>
        ) : null}
      </li>
    );
  }
  const own = message.sender === "visitor";
  return (
    <li className={cn("flex", own ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[85%] rounded-xl border px-3 py-2", own ? "border-teal/30 bg-teal-soft" : "border-border bg-card")}>
        <p className="mb-0.5 text-[11px] text-muted-foreground">
          <span className="font-semibold text-foreground">{own ? labels.you : labels.office}</span> · {time}
        </p>
        <p className="text-sm break-words whitespace-pre-wrap">{message.body}</p>
      </div>
    </li>
  );
}
