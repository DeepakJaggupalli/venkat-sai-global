import type { ReactNode } from "react";

import { TravelStepBadges } from "@/components/admin/travel-steps/step-badges";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import type { BoardRow } from "@/modules/travel-steps/queries";

function DateLine({ label, iso }: { label: string; iso: string | null }) {
  if (!iso) return null;
  return (
    <li>
      <span className="text-muted-foreground">{label}</span> <DateText value={iso} dateOnly />
    </li>
  );
}

/**
 * The tracker list: one row per website CV (Selected to Ticket) or placement still being prepared. Each row opens the
 * page where it is edited (the CV page, or the mobilisation record). Names are shown as on those pages.
 */
export function TravelBoardTable({ rows, timeZone, empty }: { rows: BoardRow[]; timeZone: string; empty: ReactNode }) {
  return (
    <DataTable
      caption="Workers between selection and travel"
      rows={rows}
      getRowId={(r) => r.key}
      rowLink={(r) => ({ href: r.href, label: r.track === "cv" ? `Open CV ${r.code}` : `Open mobilisation ${r.code}` })}
      empty={empty}
      columns={[
        {
          id: "worker",
          header: "Worker",
          primary: true,
          cell: (r) => (
            <div className="space-y-1">
              <p className="font-medium text-foreground">{r.name}</p>
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{r.code}</span>
                <StatusBadge tone="neutral" size="sm" dot={false}>
                  {r.track === "cv" ? "Website CV" : "Placement"}
                </StatusBadge>
              </p>
            </div>
          ),
        },
        { id: "trade", header: "Trade or job", cell: (r) => r.trade },
        { id: "country", header: "Country", hideOnMobile: true, cell: (r) => r.countryName ?? r.countryCode ?? "Not given" },
        { id: "step", header: "Current step", cell: (r) => <TravelStepBadges step={r.step} block={r.block} stuck={r.stuck} daysOnStep={r.daysOnStep} /> },
        {
          id: "dates",
          header: "Step dates",
          hideOnMobile: true,
          cell: (r) =>
            r.medicalAppointmentOn || r.visaAppliedOn || r.visaDecidedOn || r.travelOn ? (
              <ul className="space-y-0.5 text-sm">
                <DateLine label="Medical" iso={r.medicalAppointmentOn} />
                <DateLine label="Visa applied" iso={r.visaAppliedOn} />
                <DateLine label={r.track === "cv" ? "Visa decided" : "Visa issued"} iso={r.visaDecidedOn} />
                <DateLine label="Travel" iso={r.travelOn} />
              </ul>
            ) : (
              <span className="text-muted-foreground">None yet</span>
            ),
        },
        {
          id: "employer",
          header: "Employer and requirement",
          hideOnMobile: true,
          cell: (r) => (
            <div className="space-y-0.5 text-sm">
              <p>{r.employerName ?? "Employer not set"}</p>
              {r.requirementTitle ? <p className="text-muted-foreground">{r.requirementTitle}</p> : null}
            </div>
          ),
        },
        {
          id: "updated",
          header: "Updated",
          cell: (r) =>
            r.updatedAt ? (
              <div className="text-sm">
                <DateText value={r.updatedAt} mode="datetime" timeZone={timeZone} />
                {r.updatedByName ? <p className="text-muted-foreground">{r.updatedByName}</p> : null}
              </div>
            ) : (
              <span className="text-muted-foreground">No steps saved yet</span>
            ),
        },
      ]}
    />
  );
}
