import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ScoreSheetForm } from "@/components/interview-scores/score-sheet-form";
import { SheetPrivacyNote } from "@/components/interview-scores/sheet-people-list";
import { PortalBreadcrumb } from "@/components/layout/portal-breadcrumb";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { formatSlotDate } from "@/modules/bookings/rules";
import { orgCan, requireOrgMember } from "@/modules/identity/authz";
import { MAX_NUMBER, PORTAL_PERMISSION, PORTAL_REQUIREMENTS_PERMISSION, SCORES_FEATURES, portalSheetPath } from "@/modules/interview-scores/constants";
import { loadPortalPage } from "@/modules/interview-scores/public";
import { candidateLabel, canScoreToday, portalSheetTrail } from "@/modules/interview-scores/rules";
import { employerPeople } from "@/modules/interview-scores/view";
import { employerKindOf } from "@/modules/organizations/employer-kind";
import { requireFeature } from "@/modules/settings/feature-gate";

import { saveMemberScoreAction } from "../../actions";

export const metadata: Metadata = { title: "Interview score sheet" };

/** Employer Portal: one person's score sheet (Save, Save and next). Only people the employer may see. */
export default async function PortalScorePersonPage({ params }: { params: Promise<{ id: string; sheetId: string; number: string }> }) {
  const ctx = await requireOrgMember("employer", PORTAL_PERMISSION);
  await requireFeature(...SCORES_FEATURES);
  const { id, sheetId, number: raw } = await params;
  const number = /^\d{1,3}$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(number) || number < 1 || number > MAX_NUMBER) notFound();
  const page = await loadPortalPage(ctx, id, sheetId);
  if (!page) notFound();
  const { view, requirement } = page;
  const person = employerPeople(view).find((p) => p.number === number);
  if (!person) notFound();
  const base = portalSheetPath(requirement.id, view.sheet.id);
  const trail = portalSheetTrail(requirement, { managesRequirements: orgCan(ctx, PORTAL_REQUIREMENTS_PERMISSION), travelAgency: employerKindOf(ctx.organization) === "travel_agency" });

  return (
    <div className="space-y-6">
      <PortalBreadcrumb items={[...trail.crumbs, { label: "Interview score sheet", href: base }, { label: candidateLabel(person.number) }]} />
      <PageHeader
        title={`${candidateLabel(person.number)}: ${person.name}`}
        eyebrow={`${view.slot.title} · ${formatSlotDate(view.slot.date, "short")}`}
        backLink={{ href: base, label: "Back to the list" }}
        description={`${person.trade}${person.tokenNumber !== null ? ` · Token ${person.tokenNumber}` : ""}`}
      />
      {canScoreToday(view.slot.date) ? (
        <ScoreSheetForm
          key={person.number}
          action={saveMemberScoreAction}
          hidden={{ sheetId: view.sheet.id }}
          criteria={view.criteria}
          person={{ ...person, scoredAt: person.scoredAt?.toISOString() ?? null }}
          nameRequired={false}
          listHref={base}
          personBase={base}
        />
      ) : (
        <Callout tone="info" title={`Scoring opens on ${formatSlotDate(view.slot.date)}`}>
          Come back on the interview day to score this person.
        </Callout>
      )}
      <SheetPrivacyNote />
    </div>
  );
}
