import { CalendarClock, MapPin, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { tradeSlugForTexts } from "@/components/brand/trade-icons";
import { TradeTile } from "@/components/brand/trade-icons/trade-badge";
import { ASSIGNMENT_STATUS, daysUntil, labelOf } from "@/components/recruiter/labels";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import type { PartnerAssignmentListItem } from "@/modules/recruitment/partner-queries";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "3 of 10 left", "Limit reached" or "No limit" for an assignment's submissions. */
export function slotsLeftText(a: Pick<PartnerAssignmentListItem, "submissionLimit" | "submissionsUsed">): string {
  if (a.submissionLimit === null) return `${a.submissionsUsed} submitted · no limit`;
  const left = Math.max(0, a.submissionLimit - a.submissionsUsed);
  return left === 0 ? "Submission limit reached" : `${plural(left, "slot", "slots")} left of ${a.submissionLimit}`;
}

function dueText(a: Pick<PartnerAssignmentListItem, "dueDate" | "status">, now: Date): { text: string; urgent: boolean } | null {
  if (!a.dueDate || a.status !== "active") return null;
  const d = daysUntil(a.dueDate, now);
  if (d === null) return null;
  if (d < 0) return { text: "Past the due date", urgent: true };
  if (d === 0) return { text: "Due today", urgent: true };
  return { text: `${plural(d, "day", "days")} left`, urgent: d <= 7 };
}

/**
 * Partner Portal new look: assigned requirements as cards with the place, due date, days left, slots left and a
 * "Submit a candidate" link while the member may submit and the requirement takes submissions.
 */
export function RequirementCards({
  items,
  place,
  canSubmit,
  label,
  empty,
  tradeIcons = false,
  now = new Date(),
}: {
  items: readonly PartnerAssignmentListItem[];
  /** Place line of an assignment (city / locations and country name). */
  place: (a: PartnerAssignmentListItem) => string | null;
  /** May the member submit to this assignment now (permission, verification, status, limit). */
  canSubmit: (a: PartnerAssignmentListItem) => boolean;
  label: string;
  empty: ReactNode;
  /** The trade icon of each requirement beside its title (switch partner.trade_icons); false = the previous cards. */
  tradeIcons?: boolean;
  now?: Date;
}) {
  if (!items.length) return <>{empty}</>;
  return (
    <ul aria-label={label} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((a) => {
        const st = labelOf(ASSIGNMENT_STATUS, a.status);
        const due = dueText(a, now);
        const where = place(a);
        const title = a.title || "Requirement";
        const heading = (
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{a.requirement?.code ?? a.job?.code}</p>
            <Link
              href={`/recruiter/requirements/${a.id}`}
              className="font-heading font-semibold text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {title}
            </Link>
          </div>
        );
        return (
          <li key={a.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              {tradeIcons ? (
                <div className="flex min-w-0 items-start gap-3">
                  <TradeTile slug={tradeSlugForTexts(a.job?.title, a.requirement?.title, a.title)} />
                  {heading}
                </div>
              ) : (
                heading
              )}
              <StatusBadge tone={st.tone} size="sm">
                {st.label}
              </StatusBadge>
            </div>
            <ul className="space-y-1.5 text-sm text-muted-foreground">
              {where ? (
                <li className="flex items-center gap-2">
                  <MapPin aria-hidden="true" className="size-4 shrink-0" />
                  {where}
                </li>
              ) : null}
              <li className="flex items-center gap-2">
                <CalendarClock aria-hidden="true" className="size-4 shrink-0" />
                {a.dueDate ? (
                  <span>
                    Due <DateText value={a.dueDate} dateOnly />
                    {due ? <span className={due.urgent ? "font-medium text-warning-strong" : undefined}> · {due.text}</span> : null}
                  </span>
                ) : (
                  "No due date"
                )}
              </li>
              <li className="flex items-center gap-2">
                <Users aria-hidden="true" className="size-4 shrink-0" />
                {slotsLeftText(a)}
              </li>
            </ul>
            {canSubmit(a) ? (
              <Link
                href={`/recruiter/requirements/${a.id}/submit`}
                className="mt-auto inline-flex min-h-11 items-center gap-2 self-start text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <UserPlus aria-hidden="true" className="size-4" />
                Submit a candidate<span className="sr-only"> for {title}</span>
              </Link>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
