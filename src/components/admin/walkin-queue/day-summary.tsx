import { ActionButton } from "@/components/admin/action-button";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { QUEUE_TOKEN_SOURCES, type QueueTokenSource } from "@/db/schema/walkin-queue";
import { closeQueueDayAction } from "@/modules/walkin-queue/actions";
import type { DaySummary } from "@/modules/walkin-queue/rules";

const SOURCE_COUNT_LABELS = { booking: "Given from a booking", desk: "Walk-ins at the desk", door: "Taken with the door QR" } as const satisfies Record<QueueTokenSource, string>;

/**
 * End-of-day counts: tokens given (by source), served, did not come, skipped, not seen, cancelled and the median wait
 * from getting the token to being called. While the queue is open: Close the day (people still waiting become "not
 * seen"; the screen and the door show "closed for today").
 */
export function DaySummaryCard({ dayId, summary, open }: { dayId: string; summary: DaySummary; open: boolean }) {
  const { byStatus } = summary;
  const waitingNow = byStatus.waiting + byStatus.called;
  return (
    <SectionCard
      title="End of day"
      headingLevel="h2"
      description={open ? "Counts so far. Close the day when the last person is done." : "Counts of the day. Names and numbers on tokens are cleared later; these counts stay."}
      action={
        open ? (
          <ActionButton
            action={closeQueueDayAction.bind(null, { dayId })}
            variant="destructive"
            size="default"
            testId="close-day"
            confirm={{
              title: "Close the queue for today?",
              description: waitingNow
                ? `${waitingNow} ${waitingNow === 1 ? "person is" : "people are"} still waiting or called: they are counted as not seen. The screen and the door page show "closed for today". This cannot be undone.`
                : 'The screen and the door page show "closed for today". This cannot be undone.',
              confirmLabel: "Close the day",
              destructive: true,
            }}
          >
            Close the day
          </ActionButton>
        ) : undefined
      }
    >
      <div className="space-y-5" data-testid="day-summary">
        <StatGrid columns={4}>
          <StatCard label="Tokens given" value={summary.issued} />
          <StatCard label="Served" value={byStatus.served} />
          <StatCard label="Did not come" value={byStatus.no_show} />
          <StatCard label="Median wait" value={summary.medianWaitMinutes} unit="min" hint="From getting the token to being called" />
        </StatGrid>
        <KeyValueList
          columns={3}
          dense
          items={[
            ...QUEUE_TOKEN_SOURCES.map((s) => ({ label: SOURCE_COUNT_LABELS[s], value: String(summary.bySource[s]) })),
            { label: "Skipped", value: String(byStatus.skipped) },
            { label: "Not seen", value: String(byStatus.not_seen) },
            { label: "Cancelled", value: String(byStatus.cancelled) },
            ...(open ? [{ label: "Waiting or called now", value: String(waitingNow) }] : []),
          ]}
        />
      </div>
    </SectionCard>
  );
}
