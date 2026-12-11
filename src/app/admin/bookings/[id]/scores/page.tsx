import { Printer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CriteriaEditor } from "@/components/admin/interview-scores/criteria-editor";
import { ResultsTable } from "@/components/admin/interview-scores/results-table";
import { SharePanel } from "@/components/admin/interview-scores/share-panel";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { env } from "@/lib/env";
import { formatSlotDate, formatTimeRange } from "@/modules/bookings/rules";
import { BOOKINGS_ADMIN_PATH } from "@/modules/bookings/schemas";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { SCORES_FEATURES, SCORES_PERMISSION, scoresPrintPath } from "@/modules/interview-scores/constants";
import { getSheetForSlot } from "@/modules/interview-scores/queries";
import { canScoreToday, summariseSheet, summaryText } from "@/modules/interview-scores/rules";
import { ensureRows } from "@/modules/interview-scores/service";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Employer score sheets" };

/**
 * Staff score sheets page of one interview day: what the employer scores, the private link, and the results with
 * Apply and "type in a paper sheet". People booked since the last visit get their rows first. 404 for a day that is not
 * an interview day or while a switch is off.
 */
export default async function SlotScoresPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff(SCORES_PERMISSION);
  await requireFeature(...SCORES_FEATURES);
  const { id } = await params;
  let page = await getSheetForSlot(ctx, id);
  if (!page) notFound();
  if (page.view && (await ensureRows(ctx, page.slot.id))) page = (await getSheetForSlot(ctx, id)) ?? page;
  const { slot, view, criteria, locked, links, daysAfter, requirement } = page;
  const cancelled = slot.status === "cancelled";
  const scoringOpen = canScoreToday(slot.date);
  const visible = view ? view.people.filter((p) => p.hidden === null) : [];
  const minors = view ? view.people.filter((p) => p.hidden === "minor").length : 0;
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const canManageCandidates = staffCan(ctx, ["candidates.view", "candidates.manage"]);
  const canAskDocuments = canManageCandidates && (await featureOn("ops.document_requests"));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Employer score sheets"
        eyebrow={slot.code}
        backLink={{ href: `${BOOKINGS_ADMIN_PATH}/${slot.id}`, label: slot.title }}
        description={`${slot.title} · ${formatSlotDate(slot.date)}, ${formatTimeRange(slot.startTime, slot.endTime)}${slot.employerName ? ` · ${slot.employerName}` : ""}${requirement ? ` · ${requirement.code}` : ""}`}
        actions={
          view ? (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" className="min-h-11">
                <Link href={scoresPrintPath(slot.id, true)} data-testid="scores-print-blank">
                  <Printer aria-hidden="true" />
                  Print blank sheets
                </Link>
              </Button>
              <Button asChild variant="outline" className="min-h-11">
                <Link href={scoresPrintPath(slot.id, false)} data-testid="scores-print-filled">
                  <Printer aria-hidden="true" />
                  Print filled sheets
                </Link>
              </Button>
            </div>
          ) : undefined
        }
      />

      {cancelled ? <Callout tone="warning" title="This interview day was cancelled">The score sheet is closed. Scores saved before stay here until they are deleted after the time set in Settings.</Callout> : null}
      {minors ? (
        <Callout tone="info" title={`${minors} ${minors === 1 ? "person is" : "people are"} under 18`}>
          People under 18 are never shown to the employer and cannot be scored (the interview-day pack follows the same rule).
        </Callout>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="What the employer scores" description={view ? undefined : "Choose up to 8 things the interviewer scores from 1 to 5. A new sheet starts from the last sheet of the same requirement."}>
          <CriteriaEditor slotId={slot.id} initial={criteria} locked={locked} isNew={!view} disabled={cancelled} />
        </SectionCard>
        <SectionCard title="Private link for the interviewer">
          {view ? (
            <SharePanel slot={slot} sheet={view.sheet} state={view.state} daysAfter={daysAfter} whatsappPhone={requirement?.contactPhone ?? null} timeZone={timeZone} />
          ) : (
            <p className="text-sm text-muted-foreground">Set up the score sheet first. Then share one private link for the whole day: the interviewer needs no account.</p>
          )}
        </SectionCard>
      </div>

      {view ? (
        <SectionCard
          title={`Results (${visible.length})`}
          description={`${summaryText(summariseSheet(visible))}. Nothing changes a booking's result until you tap Apply. Group bookings are not on the sheet: add each worker as an individual booking at the desk.`}
          flush
        >
          {!scoringOpen && !cancelled ? <p className="px-5 pt-4 text-sm text-muted-foreground">Scoring opens on the interview day, {formatSlotDate(slot.date)}.</p> : null}
          <ResultsTable sheetId={view.sheet.id} criteria={view.criteria} people={view.people} links={links} canMoveCv={canManageCandidates} canAskDocuments={canAskDocuments} canType={scoringOpen && !cancelled} />
        </SectionCard>
      ) : null}
    </div>
  );
}
