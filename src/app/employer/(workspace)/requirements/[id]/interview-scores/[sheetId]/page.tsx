import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SheetDayFacts, SheetPeopleList, SheetPrivacyNote } from "@/components/interview-scores/sheet-people-list";
import { PortalBreadcrumb } from "@/components/layout/portal-breadcrumb";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { formatSlotDate } from "@/modules/bookings/rules";
import { orgCan, requireOrgMember } from "@/modules/identity/authz";
import { PORTAL_PERMISSION, PORTAL_REQUIREMENTS_PERMISSION, SCALE_HINT, SCORES_FEATURES, portalSheetPath } from "@/modules/interview-scores/constants";
import { loadPortalPage } from "@/modules/interview-scores/public";
import { canScoreToday, portalSheetTrail, summariseSheet, summaryText } from "@/modules/interview-scores/rules";
import { employerPeople } from "@/modules/interview-scores/view";
import { employerKindOf } from "@/modules/organizations/employer-kind";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Interview score sheet" };

/** Employer Portal: the people of one interview day of this requirement, each linking to their score sheet. */
export default async function PortalScoreSheetPage({ params }: { params: Promise<{ id: string; sheetId: string }> }) {
  const ctx = await requireOrgMember("employer", PORTAL_PERMISSION);
  await requireFeature(...SCORES_FEATURES);
  const { id, sheetId } = await params;
  const page = await loadPortalPage(ctx, id, sheetId);
  if (!page) notFound();
  const { view, requirement } = page;
  const people = employerPeople(view);
  const base = portalSheetPath(requirement.id, view.sheet.id);
  const trail = portalSheetTrail(requirement, { managesRequirements: orgCan(ctx, PORTAL_REQUIREMENTS_PERMISSION), travelAgency: employerKindOf(ctx.organization) === "travel_agency" });

  return (
    <div className="space-y-6">
      <PortalBreadcrumb items={[...trail.crumbs, { label: "Interview score sheet" }]} />
      <PageHeader title={view.slot.title} eyebrow={requirement.code} backLink={trail.back} description="Interview score sheet" />
      <SectionCard title="The interview day">
        <SheetDayFacts slot={view.slot} />
      </SectionCard>
      {canScoreToday(view.slot.date) ? (
        <p className="text-muted-foreground">{SCALE_HINT} Open each person, give the scores and choose Selected, Hold or Not selected.</p>
      ) : (
        <Callout tone="info" title={`Scoring opens on ${formatSlotDate(view.slot.date)}`}>
          You can see who is booked now. Come back on the interview day to score them.
        </Callout>
      )}
      <SectionCard
        title={`People (${people.length})`}
        description={summaryText(summariseSheet(people))}
      >
        <SheetPeopleList people={people} criteria={view.criteria} personBase={base} />
      </SectionCard>
      <SheetPrivacyNote />
    </div>
  );
}
