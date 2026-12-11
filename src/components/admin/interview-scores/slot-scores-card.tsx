import { ClipboardCheck, Printer } from "lucide-react";
import Link from "next/link";

import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { SCORES_FEATURES, SCORES_PERMISSION, SHEET_STATE_LABELS, SHEET_STATE_TONE, scoresAdminPath, scoresPrintPath } from "@/modules/interview-scores/constants";
import { sheetSummaryForSlot } from "@/modules/interview-scores/queries";
import { summaryText } from "@/modules/interview-scores/rules";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * "Employer score sheet" card on an interview day's page: the link's state, how many people are scored and their
 * decisions, decisions waiting to be applied, and the way to the score sheets page and the blank print sheets.
 * Renders nothing while a switch is off or without recruitment.assessments.
 */
export async function SlotScoresCard({ ctx, slotId, cancelled }: { ctx: StaffContext; slotId: string; cancelled: boolean }) {
  if (!staffCan(ctx, SCORES_PERMISSION) || (await featureOff(...SCORES_FEATURES))) return null;
  const card = await sheetSummaryForSlot(ctx, slotId);
  if (!card && cancelled) return null;
  const href = scoresAdminPath(slotId);

  return (
    <SectionCard
      title="Employer score sheet"
      icon={<ClipboardCheck />}
      description={card ? undefined : "Let the employer's interviewer score each person from 1 to 5 and choose Selected, Hold or Not selected, on a private link or on paper."}
      action={
        <div className="flex flex-wrap gap-2">
          {card ? (
            <Button asChild variant="outline" size="sm">
              <Link href={scoresPrintPath(slotId, true)} data-testid="scores-print-blank">
                <Printer aria-hidden="true" />
                Print blank sheets
              </Link>
            </Button>
          ) : null}
          <Button asChild size="sm">
            <Link href={href} data-testid="scores-open">
              {card ? "Open score sheets" : "Set up score sheet"}
            </Link>
          </Button>
        </div>
      }
    >
      {card ? (
        <div className="space-y-2 text-sm" data-testid="scores-card">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge size="sm" tone={SHEET_STATE_TONE[card.state]} srPrefix="Link:">
              {SHEET_STATE_LABELS[card.state]}
            </StatusBadge>
            <span className="text-foreground">{summaryText(card.summary)}</span>
          </div>
          {card.waiting ? (
            <p className="font-medium text-warning-strong">
              {card.waiting} {card.waiting === 1 ? "decision is" : "decisions are"} waiting to be applied to the results.
            </p>
          ) : null}
          {card.hiddenMinors ? (
            <p className="text-muted-foreground">
              {card.hiddenMinors} {card.hiddenMinors === 1 ? "person is" : "people are"} under 18 and not shown to the employer.
            </p>
          ) : null}
        </div>
      ) : null}
    </SectionCard>
  );
}
