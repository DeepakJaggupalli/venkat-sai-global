"use client";

import type { WhatsappBatchValues } from "@/db/schema/whatsapp-messages";
import { cn } from "@/lib/utils";
import { renderMessage, type FixedValues, type PersonValues } from "@/modules/whatsapp-batches/rules";

/**
 * The message as WhatsApp will show it: renderMessage() output (lines with a missing value are left out, job alerts
 * end with the STOP line) in a pre-wrapped card, with its length. Person links are stand-ins such as
 * "[private upload link]": real links are made only when a chat is opened.
 */
export function MessagePreview({
  body,
  values,
  person,
  fixed,
  stopLine,
  label = "Message preview",
  className,
}: {
  body: string;
  values: WhatsappBatchValues;
  person: PersonValues;
  fixed: FixedValues;
  stopLine: string | null;
  label?: string;
  className?: string;
}) {
  const text = renderMessage({ body, values, person, fixed, stopLine });
  return (
    <figure className={cn("space-y-1.5", className)} data-testid="whatsapp-message-preview">
      <figcaption className="text-sm font-medium">{label}</figcaption>
      <div className="rounded-xl border border-border bg-surface-subtle p-4 text-sm leading-relaxed break-words whitespace-pre-wrap">
        {text || <span className="text-muted-foreground">The message is empty.</span>}
      </div>
      <p className="text-xs text-muted-foreground">{text.length} characters</p>
    </figure>
  );
}
