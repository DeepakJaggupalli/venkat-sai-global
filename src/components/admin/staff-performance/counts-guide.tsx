import { SectionCard } from "@/components/dashboard";
import { NOT_COUNTED, type StaffMetricDef } from "@/modules/staff-performance/metrics";

/** What each column counts, and the work no record gives to a person (so it is left out). Printed with the table. */
export function StaffCountsGuide({ metrics }: { metrics: readonly StaffMetricDef[] }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2 print:block print:space-y-4">
      <SectionCard title="What each number counts" className="print:rounded-none print:border-0 print:shadow-none">
        <dl className="space-y-3 text-sm" data-testid="staff-performance-counts">
          {metrics.map((m) => (
            <div key={m.key}>
              <dt className="font-medium text-foreground">{m.label}</dt>
              <dd className="text-muted-foreground">{m.counts}</dd>
            </div>
          ))}
        </dl>
      </SectionCard>
      <SectionCard
        title="Not counted"
        description="Work that our records do not give to a person is left out, so these numbers never show everything someone did."
        className="print:rounded-none print:border-0 print:shadow-none"
      >
        <dl className="space-y-3 text-sm" data-testid="staff-performance-not-counted">
          {NOT_COUNTED.map((n) => (
            <div key={n.label}>
              <dt className="font-medium text-foreground">{n.label}</dt>
              <dd className="text-muted-foreground">{n.reason}</dd>
            </div>
          ))}
        </dl>
      </SectionCard>
    </div>
  );
}
