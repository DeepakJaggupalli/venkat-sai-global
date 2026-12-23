import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { HelpNumbers } from "@/components/help-requests/help-numbers";
import { listStaffOptions } from "@/components/admin/queries";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { employerWatchNewHref } from "@/modules/employer-watch/links";
import { HELP_KIND_LABELS, HELP_KIND_TONE, HELP_SOURCE_LABELS, HELP_STATUS_LABELS, HELP_STATUS_TONE } from "@/modules/help-requests/labels";
import { getHelpRequestDetail } from "@/modules/help-requests/queries";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

import { RequestPanel } from "../_components/request-panel";
import { RequestTimeline } from "../_components/request-timeline";
import { RequestWork } from "../_components/request-work";
import { RecordTasksCard } from "@/components/admin/staff-tasks/record-tasks-card";
import { OpenEmergencyCaseCard } from "@/components/admin/worker-welfare/open-emergency-case-card";

export const metadata: Metadata = { title: "Help request" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One urgent help request: contact the worker, work it (take, assign, notes, resolve) and follow the timeline. */
export default async function HelpRequestPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff("candidates.manage");
  await requireFeature("ops.help_requests");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const detail = await getHelpRequestDetail(ctx, id);
  if (!detail) notFound();
  const r = detail.request;
  const [staff, watchOn] = await Promise.all([listStaffOptions({ permission: "candidates.manage" }), featureOn("ops.employer_watch")]);
  const name = detail.worker?.name ?? detail.account?.name ?? null;
  const showWatch = watchOn && staffCan(ctx, ["orgs.manage", "candidates.manage"], "any") && detail.worker !== null;
  const watchHref = detail.worker ? employerWatchNewHref({ cvSubmissionId: detail.worker.id, source: "help_request", organizationId: detail.employer?.id }) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${r.code} · ${HELP_SOURCE_LABELS[r.source]}`}
        title={`${HELP_KIND_LABELS[r.kind]}${name ? `: ${name}` : ""}`}
        status={
          <span className="flex flex-wrap gap-2">
            <StatusBadge tone={HELP_STATUS_TONE[r.status]}>{HELP_STATUS_LABELS[r.status]}</StatusBadge>
            <StatusBadge tone={HELP_KIND_TONE[r.kind]}>{HELP_KIND_LABELS[r.kind]}</StatusBadge>
          </span>
        }
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Help requests", href: "/admin/help-requests" }, { label: r.code }]}
        meta={detail.assigneeName && r.status !== "resolved" ? <span className="text-sm text-muted-foreground">Taken by {detail.assigneeName}</span> : null}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <RequestPanel detail={detail} canSeeFamilyPhone={staffCan(ctx, "candidates.view_contact")} />
          <SectionCard title="Timeline">
            <RequestTimeline events={detail.events} />
          </SectionCard>
        </div>
        <aside className="space-y-6" aria-label="Work on this request">
          <RequestWork detail={detail} staff={staff} viewerId={ctx.user.id} />
          <RecordTasksCard relatedType="help_request" relatedId={r.id} />
          <OpenEmergencyCaseCard helpRequestId={r.id} />
          {showWatch && watchHref ? (
            <SectionCard title="Employer watch list" description="If the employer is the problem, record it so the team is careful with new placements.">
              <Link href={watchHref} className="font-medium text-teal-strong underline underline-offset-4">
                Add to the employer watch list
              </Link>
            </SectionCard>
          ) : null}
          <HelpNumbers contacts={detail.contacts} id="admin-help-numbers" />
        </aside>
      </div>
    </div>
  );
}
