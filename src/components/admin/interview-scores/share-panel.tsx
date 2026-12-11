import type { ReactNode } from "react";

import { ActionButton } from "@/components/admin/action-button";
import { CopyLinkButton } from "@/components/admin/copy-link-button";
import { DateText } from "@/components/shared/date-text";
import { RelativeTime } from "@/components/shared/relative-time";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatSlotDate } from "@/modules/bookings/rules";
import { shareSheetAction, sheetLinkAction, stopSheetAction } from "@/modules/interview-scores/actions";
import { LINK_MAX_DAYS, SHEET_STATE_LABELS, SHEET_STATE_TONE, type SheetState } from "@/modules/interview-scores/constants";
import { linkExpiry } from "@/modules/interview-scores/rules";
import type { SheetRow, SheetSlot } from "@/modules/interview-scores/view";

type Props = {
  slot: Pick<SheetSlot, "id" | "title" | "date">;
  sheet: Pick<SheetRow, "id" | "status" | "linkVersion" | "expiresAt" | "sharedAt" | "stoppedAt" | "lastOpenedAt" | "lastScoredAt">;
  state: SheetState;
  /** interview_scores.link_days_after. */
  daysAfter: number;
  /** The requirement's contact number, for "Send on WhatsApp" after copying. */
  whatsappPhone: string | null;
  timeZone: string;
  now?: Date;
};

/**
 * The employer's private link for the day: its state and dates, then Share link (or Share again: a new link, the old
 * one stops), Copy link with Send on WhatsApp while it works, and Stop link. The link works until the end of the
 * interview date plus the days set in Settings, never more than LINK_MAX_DAYS after it was shared.
 */
export function SharePanel({ slot, sheet, state, daysAfter, whatsappPhone, timeZone, now = new Date() }: Props) {
  const shared = sheet.linkVersion > 0;
  const canShare = state !== "cancelled" && linkExpiry(slot.date, daysAfter).getTime() > now.getTime();
  const until = `the end of ${formatSlotDate(slot.date, "short")}${daysAfter ? ` plus ${daysAfter} ${daysAfter === 1 ? "day" : "days"}` : ""}`;

  return (
    <div className="space-y-4" data-testid="score-share">
      <StatusBadge tone={SHEET_STATE_TONE[state]} srPrefix="Link:">
        {SHEET_STATE_LABELS[state]}
      </StatusBadge>

      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {shared && sheet.expiresAt && state !== "stopped" ? (
          <Row term={state === "expired" ? "Stopped working" : "Works until"}>
            <DateText value={sheet.expiresAt} mode="datetime" timeZone={timeZone} />
          </Row>
        ) : null}
        {sheet.sharedAt ? (
          <Row term="Shared">
            <RelativeTime value={sheet.sharedAt} />
          </Row>
        ) : null}
        {sheet.status === "stopped" && sheet.stoppedAt ? (
          <Row term="Stopped">
            <RelativeTime value={sheet.stoppedAt} />
          </Row>
        ) : null}
        {shared ? <Row term="Last opened (approximate)">{sheet.lastOpenedAt ? <RelativeTime value={sheet.lastOpenedAt} /> : "Not yet"}</Row> : null}
        {shared ? <Row term="Last scores saved">{sheet.lastScoredAt ? <RelativeTime value={sheet.lastScoredAt} /> : "Not yet"}</Row> : null}
      </dl>

      {state === "live" ? (
        <CopyLinkButton
          action={sheetLinkAction.bind(null, { sheetId: sheet.id })}
          label="Copy link"
          whatsappPhone={whatsappPhone}
          whatsappMessage={`Hello, here is the interview score sheet for ${slot.title} on ${formatSlotDate(slot.date, "short")}. Please score each person:`}
          testId="score-link"
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {canShare ? (
          <ActionButton
            action={shareSheetAction.bind(null, { slotId: slot.id })}
            variant={shared ? "outline" : "default"}
            testId="score-share-link"
            confirm={
              shared
                ? { title: "Share again with a new link?", description: "A new link is made. The old link stops working at once, so send the new one to the interviewer.", confirmLabel: "Share again" }
                : undefined
            }
          >
            {shared ? "Share again" : "Share link"}
          </ActionButton>
        ) : null}
        {sheet.status === "shared" && state !== "cancelled" ? (
          <ActionButton
            action={stopSheetAction.bind(null, { sheetId: sheet.id })}
            variant="ghost"
            testId="score-stop-link"
            confirm={{ title: "Stop this link?", description: "Every copy of the link stops working at once. Scores already saved stay. Share again for a new link.", confirmLabel: "Stop link", destructive: true }}
          >
            Stop link
          </ActionButton>
        ) : null}
      </div>
      <p className="text-xs text-muted-foreground">
        {canShare
          ? `A link works until ${until} (Settings), and never more than ${LINK_MAX_DAYS} days after it was shared. Employer Portal members of the requirement's company can also score while it works.`
          : state === "cancelled"
            ? "This interview day was cancelled, so the link cannot be shared."
            : "A new link would not work any more for this day. Type in paper sheets below instead."}
      </p>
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
