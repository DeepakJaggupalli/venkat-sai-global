import { ClipboardCheck } from "lucide-react";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { formatSlotDate, formatTimeRange } from "@/modules/bookings/rules";
import { orgCan, type OrgContext } from "@/modules/identity/authz";
import { PORTAL_PERMISSION, SCORES_FEATURES, portalSheetPath } from "@/modules/interview-scores/constants";
import { listPortalSheets } from "@/modules/interview-scores/queries";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * "Interview score sheets" card on the Employer Portal requirement page: the interview days of this requirement whose
 * score sheet Venkat Sai shared and that are open now, with a button to score. Renders nothing while a switch is off,
 * without employer.interviews.manage, or when no sheet is open.
 */
export async function InterviewScoresCard({ ctx, requirementId, timeZone }: { ctx: OrgContext<"employer">; requirementId: string; timeZone: string }) {
  if (!orgCan(ctx, PORTAL_PERMISSION) || (await featureOff(...SCORES_FEATURES))) return null;
  const sheets = await listPortalSheets(ctx, requirementId);
  if (!sheets.length) return null;
  return (
    <SectionCard title="Interview score sheets" icon={<ClipboardCheck />} description="Score each person from 1 (poor) to 5 (excellent) and choose Selected, Hold or Not selected. Only Venkat Sai Global staff see your scores.">
      <ul className="divide-y divide-border" data-testid="portal-score-sheets">
        {sheets.map((s) => (
          <li key={s.sheetId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="font-medium text-foreground">{s.slot.title}</p>
              <p className="text-sm text-muted-foreground">
                {formatSlotDate(s.slot.date, "short")}, {formatTimeRange(s.slot.startTime, s.slot.endTime)} · Scored {s.summary.scored} of {s.summary.total}
                {s.expiresAt ? (
                  <>
                    {" "}
                    · open until <DateText value={s.expiresAt} mode="datetime" timeZone={timeZone} />
                  </>
                ) : null}
              </p>
            </div>
            <Button asChild size="sm">
              <Link href={portalSheetPath(requirementId, s.sheetId)} data-testid="portal-score-open">
                Open score sheet
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
