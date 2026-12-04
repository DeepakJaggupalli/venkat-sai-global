import { Building2 } from "lucide-react";
import type { Metadata } from "next";

import { ActionForm } from "@/components/admin/action-form";
import { flagFields } from "@/components/admin/employer-watch/flag-fields";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { sp, type SearchParams } from "@/lib/http";
import { addFlagAction } from "@/modules/employer-watch/actions";
import { EMPLOYER_WATCH_PATH } from "@/modules/employer-watch/constants";
import { cvForNewFlag, employerOptions } from "@/modules/employer-watch/queries";
import { newFlagQuerySchema } from "@/modules/employer-watch/schemas";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Add an employer to the watch list" };

const FROM: Record<"staff" | "checkin" | "help_request", string> = { staff: "report", checkin: "check-in", help_request: "help request" };

/**
 * Add a flag (orgs.manage or candidates.manage). Other features link here with the URL contract
 * ?organizationId=&cv=&source=&reason= (invalid values are ignored); a CV pre-fills the employer it was supplied to.
 */
export default async function NewEmployerWatchFlagPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff(["orgs.manage", "candidates.manage"], "any");
  await requireFeature("ops.employer_watch");
  const params = await searchParams;
  const query = newFlagQuerySchema.parse({ organizationId: sp(params, "organizationId"), cv: sp(params, "cv"), source: sp(params, "source"), reason: sp(params, "reason") });
  const [options, cv] = await Promise.all([employerOptions(ctx), query.cv ? cvForNewFlag(ctx, query.cv) : Promise.resolve(null)]);
  const known = (id: string | null | undefined) => (id && options.some((o) => o.value === id) ? id : undefined);
  const organizationId = known(query.organizationId) ?? known(cv?.placedOrganizationId);
  const source = query.source ?? "staff";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Add an employer to the watch list"
        description="Record what happened so staff see a warning before sending workers to this employer. Do not send also blocks the steps that move workers forward."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Employer watch list", href: EMPLOYER_WATCH_PATH }, { label: "Add an employer" }]}
      />
      {cv ? (
        <Callout tone="info" title={`From ${cv.name ?? `CV ${cv.code}`}'s ${FROM[source]}`}>
          The flag links to this worker&apos;s CV ({cv.code}, {cv.trade}) so staff can see where the concern came from.
          {cv.placedOrganizationId ? null : " No employer is recorded on the CV (Supplied to), so choose the employer below."}
        </Callout>
      ) : null}
      {options.length ? (
        <SectionCard className="max-w-2xl">
          <ActionForm
            action={addFlagAction}
            fields={flagFields({ permissions: ctx.permissions, employers: { options, defaultValue: organizationId }, reason: query.reason })}
            hidden={{ source, cvSubmissionId: cv?.id }}
            submitLabel="Add to watch list"
            successHref={staffCan(ctx, "orgs.view") ? "/admin/organizations/{id}#employer-watch" : EMPLOYER_WATCH_PATH}
            testId="employer-watch-new"
          />
        </SectionCard>
      ) : (
        <EmptyState icon={<Building2 />} title="No employers yet" description="Employers appear here once they register on the Employer Portal or your team adds them." />
      )}
    </div>
  );
}
