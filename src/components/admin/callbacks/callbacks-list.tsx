import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import { Button } from "@/components/ui/button";
import { assignCallbackToMeAction } from "@/modules/callbacks/actions";
import {
  CALLBACK_LANGUAGE_LABELS,
  CALLBACK_OUTCOME_LABELS,
  CALLBACK_TAB_LABELS,
  CALLBACK_TIME_ZONE,
  CALLBACK_TOPIC_LABELS,
  CALLBACK_WINDOW_LABELS,
  callbackAdminHref,
  queueTab,
  type CallbackTab,
} from "@/modules/callbacks/rules";
import type { CallbackListItem } from "@/modules/callbacks/types";

export const CALLBACK_TAB_TONE: Record<CallbackTab, Tone> = { new: "info", due: "warning", overdue: "danger", later: "neutral", done: "success" };

/** When the request is due, in India time (the office's call windows are India time). */
export function CallbackDue({ item, now }: { item: Pick<CallbackListItem, "status" | "attempts" | "dueAt" | "dueBy" | "closedAt" | "lastOutcome">; now: Date }) {
  const tab = queueTab(item, now);
  if (tab === "done") {
    return (
      <>
        Closed <DateText value={item.closedAt} mode="datetime" timeZone={CALLBACK_TIME_ZONE} />
        {item.lastOutcome ? `: ${CALLBACK_OUTCOME_LABELS[item.lastOutcome]}` : ""}
      </>
    );
  }
  return (
    <>
      {tab === "overdue" ? "Window ended " : "Call between "}
      {tab === "overdue" ? (
        <DateText value={item.dueBy} mode="datetime" timeZone={CALLBACK_TIME_ZONE} />
      ) : (
        <>
          <DateText value={item.dueAt} mode="datetime" timeZone={CALLBACK_TIME_ZONE} /> and <DateText value={item.dueBy} mode="datetime" timeZone={CALLBACK_TIME_ZONE} />
        </>
      )}{" "}
      (India time)
    </>
  );
}

/** One page of the Call-backs queue: masked numbers, topic, language and window, who has it, and Assign to me. */
export function CallbacksList({ items, now }: { items: CallbackListItem[]; now: Date }) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="callback-list">
      {items.map((item) => {
        const tab = queueTab(item, now);
        return (
          <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 p-4" data-testid="callback-row">
            <div className="min-w-0 space-y-1">
              <p className="flex flex-wrap items-center gap-2">
                <Link href={callbackAdminHref(item.id)} className="font-medium text-foreground underline-offset-4 hover:underline">
                  {item.code}
                </Link>
                <StatusBadge size="sm" tone={CALLBACK_TAB_TONE[tab]}>
                  {CALLBACK_TAB_LABELS[tab]}
                </StatusBadge>
                <StatusBadge size="sm" tone="brand" dot={false}>
                  {CALLBACK_TOPIC_LABELS[item.topic]}
                </StatusBadge>
              </p>
              <p className="font-medium text-foreground">
                {item.name} <span className="font-normal text-muted-foreground">· {item.phoneMasked}</span>
              </p>
              <p className="text-sm text-muted-foreground">
                {CALLBACK_WINDOW_LABELS[item.timeWindow]} · Speak {CALLBACK_LANGUAGE_LABELS[item.language]}
                {item.attempts ? ` · ${item.attempts} ${item.attempts === 1 ? "call" : "calls"} logged` : ""}
              </p>
              <p className="text-sm text-muted-foreground">
                <CallbackDue item={item} now={now} />
                {item.status === "open" ? ` · ${item.assignedToMe ? "Assigned to you" : item.assigneeName ? `Assigned to ${item.assigneeName}` : "Not assigned"}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button asChild size="sm" variant="outline">
                <Link href={callbackAdminHref(item.id)}>
                  Open<span className="sr-only"> {item.code}</span>
                </Link>
              </Button>
              {item.status === "open" && !item.assignedToMe ? (
                <ActionButton action={assignCallbackToMeAction.bind(null, { id: item.id })} testId="callback-assign-me">
                  Assign to me<span className="sr-only"> {item.code}</span>
                </ActionButton>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
