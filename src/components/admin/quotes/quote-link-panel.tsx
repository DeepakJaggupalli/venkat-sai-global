import { Mail } from "lucide-react";
import type { ReactNode } from "react";

import { ActionButton } from "@/components/admin/action-button";
import { CopyLinkButton } from "@/components/admin/copy-link-button";
import { DateText } from "@/components/shared/date-text";
import { RelativeTime } from "@/components/shared/relative-time";
import { emailQuoteLinkAction, quoteLinkAction, shareQuoteAction, stopQuoteLinkAction } from "@/modules/quotes/actions";
import type { QuoteDetail } from "@/modules/quotes/queries";
import { linkCapAt } from "@/modules/quotes/rules";

type Props = {
  detail: QuoteDetail;
  linkDays: number;
  canWrite: boolean;
  /** commercial.quote_links: off = no link, no sending (the Employer Portal still shows sent quotes). */
  linksOn: boolean;
  timeZone: string;
  now?: Date;
};

/**
 * Sending the quote: Send (draft) or Share again (a new link, the old one stops), Copy link with Send on WhatsApp,
 * Email the link (branded email to the employer's address) and Stop link. The link works for quotes.link_days.
 */
export function QuoteLinkPanel({ detail, linkDays, canWrite, linksOn, timeZone, now = new Date() }: Props) {
  const { row, view } = detail;
  const open = row.status === "draft" || row.status === "sent";
  const cap = row.linkIssuedAt ? linkCapAt(row.linkIssuedAt, linkDays) : null;
  const live = linksOn && Boolean(cap && cap.getTime() > now.getTime());
  if (!linksOn) {
    return (
      <div className="space-y-3" data-testid="quote-link-panel">
        <p className="text-sm text-muted-foreground">Quote links are switched off (Settings, Modules). A sent quote shows in the Employer Portal of the requirement&apos;s company, where members who manage billing can accept it.</p>
        {canWrite && row.status === "draft" ? (
          <ActionButton action={shareQuoteAction.bind(null, { id: row.id })} variant="default" testId="quote-share" confirm={{ title: "Send this quote?", description: "The quote can no longer be edited after this. The employer reads it in the Employer Portal.", confirmLabel: "Send quote" }}>
            Send quote
          </ActionButton>
        ) : null}
      </div>
    );
  }
  const shared = row.linkVersion > 0;

  return (
    <div className="space-y-4" data-testid="quote-link-panel">
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <Row term="Link">{live && cap ? <>Works until <DateText value={cap} mode="datetime" timeZone={timeZone} /></> : shared ? "Stopped or expired" : "Not shared yet"}</Row>
        <Row term="Employer's email">{row.recipientEmail ?? "Not given"}</Row>
        {row.sentAt ? (
          <Row term="First sent">
            <RelativeTime value={row.sentAt} />
            {detail.people.sentBy ? ` by ${detail.people.sentBy}` : ""}
          </Row>
        ) : null}
        {shared ? <Row term="Last opened (approximate)">{row.lastViewedAt ? <RelativeTime value={row.lastViewedAt} /> : "Not yet"}</Row> : null}
      </dl>

      {live ? (
        <CopyLinkButton
          action={quoteLinkAction.bind(null, { id: row.id })}
          label="Copy link"
          whatsappPhone={detail.requirementContactPhone}
          whatsappMessage={`Hello${row.recipientName ? ` ${row.recipientName}` : ""}, here is our quote ${row.code} (${view.title}). You can read it and accept it online:`}
          testId="quote-copy-link"
        />
      ) : null}

      {canWrite && open ? (
        <div className="flex flex-wrap items-center gap-2">
          <ActionButton
            action={shareQuoteAction.bind(null, { id: row.id })}
            variant={shared ? "outline" : "default"}
            testId="quote-share"
            confirm={
              shared
                ? { title: "Share again with a new link?", description: "A new link is made. The old link stops working at once, so send the new one to the employer.", confirmLabel: "Share again" }
                : { title: "Send this quote?", description: "The quote can no longer be edited after this. The employer can read it on the link and in the Employer Portal.", confirmLabel: "Send quote" }
            }
          >
            {shared ? "Share again" : "Send quote"}
          </ActionButton>
          {live && row.status === "sent" && row.recipientEmail ? (
            <ActionButton action={emailQuoteLinkAction.bind(null, { id: row.id })} icon={<Mail aria-hidden="true" />} testId="quote-email-link">
              Email the link
            </ActionButton>
          ) : null}
          {live ? (
            <ActionButton
              action={stopQuoteLinkAction.bind(null, { id: row.id })}
              variant="ghost"
              testId="quote-stop-link"
              confirm={{ title: "Stop this link?", description: "Every copy of the link stops working at once. Share again for a new link.", confirmLabel: "Stop link", destructive: true }}
            >
              Stop link
            </ActionButton>
          ) : null}
        </div>
      ) : null}
      {open ? <p className="text-xs text-muted-foreground">A link works for {linkDays} days (Settings, Quotes). The employer accepts with their name and a code sent to the email above.</p> : null}
    </div>
  );
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}
