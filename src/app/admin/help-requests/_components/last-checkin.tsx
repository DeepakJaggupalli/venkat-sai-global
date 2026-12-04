import { DateText } from "@/components/shared/date-text";
import type { CheckinSummary } from "@/modules/help-requests/queries";

function Answer({ label, value }: { label: string; value: boolean | null }) {
  if (value === null) return null;
  return (
    <span className={value ? "text-success-strong" : "font-semibold text-danger-strong"}>
      {label}: {value ? "Yes" : "No"}
    </span>
  );
}

/** The worker's latest safety check-in: the three answers, or whether it was sent (never the check-in message). */
export function LastCheckin({ checkin }: { checkin: CheckinSummary }) {
  return (
    <span className="inline-flex flex-wrap gap-x-3 gap-y-1">
      <span className="text-muted-foreground">Day {checkin.dayMark} check-in:</span>
      {checkin.answeredAt ? (
        <>
          <Answer label="Reached safely" value={checkin.reachedSafely} />
          <Answer label="Paid on time" value={checkin.paidOnTime} />
          <Answer label="Work, food and stay as promised" value={checkin.treatedWell} />
          <span className="text-muted-foreground">
            (<DateText value={checkin.answeredAt} />)
          </span>
        </>
      ) : (
        <span className="text-muted-foreground">{checkin.sentAt ? "sent, no answer yet" : "not sent yet"}</span>
      )}
    </span>
  );
}
