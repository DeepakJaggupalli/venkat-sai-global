import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";

import { ContractSection, SalarySection } from "@/components/admin/employer-scorecard/contract-salary-section";
import { FeedbackSection, ReviewsSection } from "@/components/admin/employer-scorecard/feedback-section";
import { PaymentsSection } from "@/components/admin/employer-scorecard/payments-section";
import { PlacedSection } from "@/components/admin/employer-scorecard/placed-section";
import { RequirementsSection } from "@/components/admin/employer-scorecard/requirements-section";
import { ReturnsSection } from "@/components/admin/employer-scorecard/returns-section";
import { SignalBadge } from "@/components/admin/employer-scorecard/signal-badge";
import { SignalPanel } from "@/components/admin/employer-scorecard/signal-panel";
import { WatchHistorySection } from "@/components/admin/employer-scorecard/watch-history-section";
import { CheckinsSection, HelpSection } from "@/components/admin/employer-scorecard/welfare-section";
import { PortalBreadcrumb } from "@/components/layout/portal-breadcrumb";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { EMPLOYER_SCORECARD_PATH } from "@/modules/employer-scorecard/constants";
import { getEmployerScorecard } from "@/modules/employer-scorecard/queries";
import { scorecardIdSchema } from "@/modules/employer-scorecard/schemas";
import { EMPLOYER_WATCH_PATH } from "@/modules/employer-watch/constants";
import { employerWatchCardHref } from "@/modules/employer-watch/links";
import { requireStaff } from "@/modules/identity/authz";
import { EMPLOYER_KIND_LABELS } from "@/modules/organizations/employer-kind";
import { requireFeature } from "@/modules/settings/feature-gate";

type Params = Promise<{ id: string }>;

/** One read per request for the metadata and the page (the scorecard runs a query per source). */
const load = cache(async (id: string) => {
  const ctx = await requireStaff(["orgs.view", "candidates.manage"], "any");
  await requireFeature("ops.employer_scorecard");
  const parsed = scorecardIdSchema.safeParse(id);
  return parsed.success ? getEmployerScorecard(ctx, parsed.data) : null;
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const scorecard = await load((await params).id);
  return { title: scorecard ? `Scorecard: ${scorecard.organization.name}` : "Employer scorecard" };
}

/**
 * One employer's scorecard (orgs.view or candidates.manage): the signal with its reasons and rule, then every source
 * that is switched on. Detail lists, notes and money follow the viewer's permissions. Internal only.
 */
export default async function EmployerScorecardPage({ params }: { params: Params }) {
  const scorecard = await load((await params).id);
  if (!scorecard) notFound();
  const { organization: org, facts, placed, can, sources, thresholds } = scorecard;

  return (
    <div className="space-y-6">
      <PortalBreadcrumb items={[{ label: "Employer scorecards", href: EMPLOYER_SCORECARD_PATH }, { label: org.name }]} />
      <PageHeader
        eyebrow={`Employer · ${EMPLOYER_KIND_LABELS[org.employerKind ?? "direct_company"]}`}
        title={org.name}
        status={<SignalBadge signal={scorecard.signal.signal} />}
        description="From our own records only. Internal: never share it with the employer, partners or workers."
        actions={[
          ...(can.openEmployer ? [{ label: "Employer page", href: `/admin/organizations/${org.id}`, variant: "outline" as const }] : []),
          ...(sources.watch ? [{ label: "Watch list", href: can.openEmployer ? employerWatchCardHref(org.id) : EMPLOYER_WATCH_PATH, variant: "outline" as const }] : []),
        ]}
      />
      <SignalPanel scorecard={scorecard} />
      <StatGrid columns={4}>
        <StatCard label="Workers placed" value={placed.total} hint="All time" />
        <StatCard label="Placed this year" value={placed.thisYear} />
        <StatCard label="Workers with problems" value={facts.problemWorkers} hint={`Last ${thresholds.lookbackMonths} months, each worker once`} />
        <StatCard label="Oldest unpaid invoice" value={facts.oldestOverdueDays} unit="days past due" hint={facts.oldestOverdueDays ? undefined : "None past its due date"} />
      </StatGrid>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <PlacedSection scorecard={scorecard} />
        <HelpSection scorecard={scorecard} />
        <ContractSection scorecard={scorecard} />
        <SalarySection scorecard={scorecard} />
        <CheckinsSection scorecard={scorecard} />
        <WatchHistorySection scorecard={scorecard} />
      </div>
      {/* Full width: their tables have six or seven columns, which a half-width card cuts off behind a sideways scroll. */}
      <PaymentsSection scorecard={scorecard} />
      <RequirementsSection scorecard={scorecard} />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <FeedbackSection scorecard={scorecard} />
        <ReviewsSection scorecard={scorecard} />
        <ReturnsSection scorecard={scorecard} />
      </div>
    </div>
  );
}
