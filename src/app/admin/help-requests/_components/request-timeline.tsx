import { Timeline, type TimelineItem } from "@/components/shared/timeline";
import type { Tone } from "@/components/shared/tones";
import { HELP_REQUEST_KINDS, HELP_REQUEST_OUTCOMES, HELP_REQUEST_SOURCES, type HelpRequestEventAction, type HelpRequestKind, type HelpRequestOutcome, type HelpRequestSource } from "@/db/schema/help-requests";
import { HELP_EVENT_LABELS, HELP_KIND_LABELS, HELP_OUTCOME_LABELS, HELP_SOURCE_LABELS } from "@/modules/help-requests/labels";
import type { HelpRequestEventItem } from "@/modules/help-requests/queries";

const TONE: Record<HelpRequestEventAction, Tone> = {
  created: "danger",
  worker_update: "warning",
  family_report: "danger",
  assigned: "info",
  note: "neutral",
  reminded: "warning",
  resolved: "success",
};

function pick<T extends string>(values: readonly T[], value: unknown): T | null {
  return typeof value === "string" && (values as readonly string[]).includes(value) ? (value as T) : null;
}

function title(e: HelpRequestEventItem): string {
  const m = e.metadata;
  switch (e.action) {
    case "created": {
      const source = pick<HelpRequestSource>(HELP_REQUEST_SOURCES, m.source);
      return source ? `Request sent from the ${HELP_SOURCE_LABELS[source]}` : HELP_EVENT_LABELS.created;
    }
    case "worker_update": {
      const kind = pick<HelpRequestKind>(HELP_REQUEST_KINDS, m.kind);
      const previous = pick<HelpRequestKind>(HELP_REQUEST_KINDS, m.previousKind);
      if (!kind) return HELP_EVENT_LABELS.worker_update;
      return `Worker pressed again: ${HELP_KIND_LABELS[kind]}${previous && previous !== kind ? ` (was ${HELP_KIND_LABELS[previous]})` : ""}`;
    }
    case "assigned":
      if (!m.assigneeUserId) return "Unassigned: waiting again";
      if (e.assigneeName && e.assigneeName === e.actorName) return `${e.assigneeName} took it`;
      return `Assigned to ${e.assigneeName ?? "a team member"}`;
    case "resolved": {
      const outcome = pick<HelpRequestOutcome>(HELP_REQUEST_OUTCOMES, m.outcome);
      return outcome ? `Resolved: ${HELP_OUTCOME_LABELS[outcome]}` : HELP_EVENT_LABELS.resolved;
    }
    default:
      return HELP_EVENT_LABELS[e.action];
  }
}

/** Everything that happened, newest first: what the worker or family added and what staff did. */
export function RequestTimeline({ events }: { events: HelpRequestEventItem[] }) {
  const items: TimelineItem[] = events.map((e) => ({
    id: e.id,
    title: title(e),
    at: e.createdAt,
    actor: e.actorName ? { name: e.actorName } : null,
    note: e.note,
    tone: TONE[e.action],
  }));
  return <Timeline label="Help request timeline" items={items} timeFormat="absolute" />;
}
