import { MessageCircle } from "lucide-react";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { StaffRequestListItem } from "@/modules/document-requests/queries";
import { adminRequestHref, LANGUAGE_LABELS, REQUEST_STATUS_LABELS, REQUEST_STATUS_TONES, WHATSAPP_KIND_LABELS, whatsappRoutePath } from "@/modules/document-requests/rules";

const LIST_LINK = "font-medium text-teal-strong underline underline-offset-4";

/**
 * Rows of the document requests list: reference, person, requirement, what is waiting, the link's end and the last
 * WhatsApp send. On the To send and Reminder due tabs each open row has its WhatsApp button (a plain link to the
 * logged route), so the tab works as the send queue. A number that opted out of WhatsApp shows "WhatsApp off" and a
 * link to the request, where staff copy the link to send it another way.
 */
export function DocumentRequestsList({ items, timeZone, showWhatsapp }: { items: StaffRequestListItem[]; timeZone: string; showWhatsapp: boolean }) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="drq-list">
      {items.map((r) => {
        const who = r.personName ?? "Name not known";
        return (
          <li key={r.id} className="flex flex-col gap-3 p-4 text-sm lg:flex-row lg:items-start lg:justify-between" data-testid="drq-row">
            <div className="min-w-0 space-y-1">
              <p className="flex flex-wrap items-center gap-2">
                <Link href={adminRequestHref(r.id)} className={LIST_LINK}>
                  {r.code}
                </Link>
                <StatusBadge size="sm" tone={REQUEST_STATUS_TONES[r.state]}>
                  {REQUEST_STATUS_LABELS[r.state]}
                </StatusBadge>
                {r.optedOut ? (
                  <StatusBadge size="sm" tone="warning">
                    WhatsApp off
                  </StatusBadge>
                ) : null}
                <span className="font-medium text-foreground">{who}</span>
                <span className="text-muted-foreground">
                  {r.subject.kind === "cv" ? `CV ${r.personRef ?? ""}`.trim() : "People Portal profile"} · {LANGUAGE_LABELS[r.language]}
                </span>
              </p>
              {r.requirement ? (
                <p className="text-muted-foreground">
                  For{" "}
                  <Link href={`/admin/requirements/${r.requirement.id}`} className={LIST_LINK}>
                    {r.requirement.code}
                  </Link>{" "}
                  {r.requirement.title}
                </p>
              ) : null}
              <p className="text-muted-foreground">
                {r.waitingReview ? <span className="font-medium text-warning-strong">{r.waitingReview} to review</span> : null}
                {r.waitingReview && r.toSend ? " · " : null}
                {r.toSend ? `${r.toSend} still to send` : null}
                {!r.waitingReview && !r.toSend ? "Nothing waiting" : null}
                {" · "}
                {r.state === "open" ? (
                  <>
                    link works until <DateText value={r.expiresAt} timeZone={timeZone} />
                  </>
                ) : r.closedAt ? (
                  <>
                    closed <DateText value={r.closedAt} timeZone={timeZone} />
                  </>
                ) : (
                  "closed"
                )}
                {" · "}
                {r.lastSentAt ? (
                  <>
                    sent {r.sentCount} time{r.sentCount === 1 ? "" : "s"}, last <DateText value={r.lastSentAt} timeZone={timeZone} />
                    {r.reminderCount ? `, ${r.reminderCount} reminder${r.reminderCount === 1 ? "" : "s"}` : ""}
                  </>
                ) : (
                  "not sent on WhatsApp yet"
                )}
              </p>
            </div>
            {showWhatsapp && r.state === "open" && r.toSend ? (
              r.optedOut ? (
                <Button asChild size="sm" variant="outline" className="shrink-0">
                  <Link href={adminRequestHref(r.id)} data-testid="drq-row-opted-out">
                    Open to copy the link
                    <span className="sr-only">: {who}, who asked not to get WhatsApp messages</span>
                  </Link>
                </Button>
              ) : (
                <Button asChild size="sm" className="shrink-0">
                  <a href={whatsappRoutePath(r.id)} target="_blank" rel="noopener noreferrer" data-testid="drq-row-whatsapp">
                    <MessageCircle aria-hidden="true" />
                    {WHATSAPP_KIND_LABELS[r.nextKind]}
                    <span className="sr-only">: {who}</span>
                  </a>
                </Button>
              )
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
