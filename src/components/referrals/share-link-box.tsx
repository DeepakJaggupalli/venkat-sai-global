"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { WhatsAppIcon } from "@/components/public/contact-links";
import { CONTACT_BUTTON_STYLES } from "@/components/public/requirements/contact-buttons";

import { copyText } from "./copy-text";
import type { ShareLinkLabels } from "./labels";

/**
 * A worker's personal link: the read-only link, Share on WhatsApp (the text in the worker's language, made on the
 * server), Copy link and the code. `announce` (straight after "Get my link") takes focus so screen readers hear it.
 */
export function ShareLinkBox({
  url,
  code,
  whatsappHref,
  labels,
  announce = false,
  idPrefix,
}: {
  url: string;
  code: string;
  whatsappHref: string;
  labels: ShareLinkLabels;
  announce?: boolean;
  idPrefix: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (announce) box.current?.focus();
  }, [announce]);

  useEffect(() => {
    if (copied === "idle") return;
    const timer = window.setTimeout(() => setCopied("idle"), 3000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async () => setCopied((await copyText(url, input.current)) ? "copied" : "failed");
  const inputId = `${idPrefix}-link`;

  return (
    <div
      ref={box}
      tabIndex={announce ? -1 : undefined}
      role={announce ? "status" : undefined}
      className="space-y-4 focus:outline-none"
      data-testid="worker-referral-link-box"
    >
      {announce ? <p className="font-semibold text-foreground">{labels.ready}</p> : null}
      <div className="space-y-2">
        <label htmlFor={inputId} className="text-sm font-medium text-foreground">
          {labels.title}
        </label>
        <input
          id={inputId}
          ref={input}
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          translate="no"
          dir="ltr"
          className="h-12 w-full min-w-0 rounded-xl border border-border bg-surface-subtle px-3 font-mono text-base text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          data-testid="worker-referral-link"
        />
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={CONTACT_BUTTON_STYLES.whatsapp} data-testid="worker-referral-whatsapp">
          <WhatsAppIcon className="text-green-strong" />
          <span>{labels.whatsapp}</span>
          <span className="sr-only"> {labels.opensWhatsApp}</span>
        </a>
        <button type="button" onClick={copy} className={CONTACT_BUTTON_STYLES.outline} data-testid="worker-referral-copy">
          {copied === "copied" ? <Check aria-hidden="true" className="text-success-strong" /> : <Copy aria-hidden="true" />}
          {copied === "copied" ? labels.copied : labels.copy}
        </button>
      </div>
      {/* One live region: while the box itself is the status region (after "Get my link"), the copy result is announced through it. */}
      <p role={announce ? undefined : "status"} className="min-h-5 text-sm text-muted-foreground">
        {copied === "copied" ? labels.copiedText : copied === "failed" ? labels.copyFailed : ""}
      </p>
      <p className="text-sm text-foreground">
        {labels.code.split("{code}")[0]}
        <strong className="font-mono text-base tracking-wider" translate="no" data-testid="referral-code">
          {code}
        </strong>
        {labels.code.split("{code}")[1] ?? ""}
      </p>
    </div>
  );
}
