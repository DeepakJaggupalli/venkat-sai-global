import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Eye } from "lucide-react";

import { ActionForm } from "@/components/admin/action-form";
import { ActivityList } from "@/components/admin/employer-shortlists/activity-list";
import { CandidatePicker } from "@/components/admin/employer-shortlists/candidate-picker";
import { SharePanel } from "@/components/admin/employer-shortlists/share-panel";
import { ShortlistItems } from "@/components/admin/employer-shortlists/shortlist-items";
import { EmployerWatchBanner } from "@/components/admin/employer-watch/watch-banner";
import { whatsappManyAction } from "@/components/admin/whatsapp-batches/whatsapp-many";
import { PortalBreadcrumb } from "@/components/layout/portal-breadcrumb";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { env } from "@/lib/env";
import { updateShortlistFormAction } from "@/modules/employer-shortlists/actions";
import {
  CLOSED_REQUIREMENT_STATUSES,
  LINK_STATE_LABELS,
  LINK_STATE_TONE,
  MANAGE_PERMISSIONS,
  MAX_ITEMS,
  NO_CONTACT_HINT,
  SHORTLIST_FEATURE,
  SHORTLIST_LIMITS,
  VIEW_PERMISSIONS,
} from "@/modules/employer-shortlists/constants";
import { getShortlistDetail, listPickerMatches, searchPickerCvs, shortlistPersonKeys } from "@/modules/employer-shortlists/queries";
import { answerSummaryText } from "@/modules/employer-shortlists/rules";
import { pickerSearchSchema } from "@/modules/employer-shortlists/schemas";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

type Params = Promise<{ id: string; shortlistId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata: Metadata = { title: "Shortlist for the employer" };

/**
 * The shortlist builder: the people and their cards, agreement and CV copies, the candidate picker, the link (share,
 * copy, email, extend, stop) and the employer's activity. requirements.view + candidates.view to see it;
 * recruitment.manage to change it.
 */
export default async function ShortlistBuilderPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const ctx = await requireStaff([...VIEW_PERMISSIONS]);
  await requireFeature(SHORTLIST_FEATURE);
  const { id, shortlistId } = await params;
  if (!UUID.test(id) || !UUID.test(shortlistId)) notFound();
  const detail = await getShortlistDetail(ctx, id, shortlistId);
  if (!detail) notFound();
  const { shortlist: s, requirement, items, state, summary } = detail;
  const sp = await searchParams;
  const { q } = pickerSearchSchema.parse({ q: typeof sp.q === "string" ? sp.q : undefined });

  const canManage = staffCan(ctx, [...MANAGE_PERMISSIONS]);
  const canEdit = canManage && !CLOSED_REQUIREMENT_STATUSES.includes(requirement.status);
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const base = `/admin/requirements/${requirement.id}/shortlists/${s.id}`;

  const [matches, results] = canEdit && items.length < MAX_ITEMS
    ? await shortlistPersonKeys(s.id).then((exclude) => Promise.all([listPickerMatches(ctx, requirement.id, exclude), searchPickerCvs(ctx, q, exclude)]))
    : [null, []];
  const whatsappMany = items.length ? await whatsappManyAction(ctx, { kind: "shortlist", id: s.id }, "WhatsApp these people") : [];

  return (
    <div className="space-y-6">
      <PortalBreadcrumb
        items={[
          { label: "Requirements", href: "/admin/requirements" },
          { label: requirement.code, href: `/admin/requirements/${requirement.id}` },
          { label: s.code },
        ]}
      />
      <PageHeader
        eyebrow={`${s.code} · Shortlist for ${requirement.employerName}`}
        title={s.title}
        description={`${requirement.code} · ${requirement.title}`}
        status={
          <StatusBadge tone={LINK_STATE_TONE[state]} srPrefix="Link:">
            {LINK_STATE_LABELS[state]}
          </StatusBadge>
        }
        backLink={{ href: `/admin/requirements/${requirement.id}`, label: "Back to the requirement" }}
        actions={items.length ? [{ label: "Preview as employer", href: `${base}/preview`, icon: <Eye />, variant: "outline" }, ...whatsappMany] : undefined}
      />
      <EmployerWatchBanner target={{ requirementId: requirement.id }} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <SectionCard title={`People (${items.length} of ${MAX_ITEMS})`} description={items.length ? answerSummaryText(summary) : "The employer sees each person as Candidate 1, Candidate 2 and so on."}>
            <ShortlistItems items={items} requirementId={requirement.id} shortlistId={s.id} canEdit={canEdit} canDownload={canManage} />
          </SectionCard>
          {canEdit ? (
            <SectionCard title="Add people" description="Only people who agree to be shown to this employer. You confirm that for each one before you share.">
              <CandidatePicker shortlistId={s.id} matches={matches} results={results} q={q} count={items.length} />
            </SectionCard>
          ) : null}
        </div>

        <div className="min-w-0 space-y-6">
          <SectionCard title="Link for the employer">
            <SharePanel detail={detail} canEdit={canEdit} timeZone={timeZone} />
          </SectionCard>
          <SectionCard title="What the employer reads" description={canEdit ? NO_CONTACT_HINT : undefined}>
            {canEdit ? (
              <ActionForm
                action={updateShortlistFormAction}
                hidden={{ id: s.id }}
                fields={[
                  { name: "title", label: "Name of the shortlist", required: true, defaultValue: s.title, hint: `Up to ${SHORTLIST_LIMITS.title} characters` },
                  { name: "messageToEmployer", label: "Message to the employer", kind: "textarea", optional: true, rows: 4, defaultValue: s.messageToEmployer },
                ]}
                submitLabel="Save"
                testId="shortlist-details-form"
              />
            ) : (
              <p className="whitespace-pre-line text-sm text-foreground">{s.messageToEmployer || "No message."}</p>
            )}
          </SectionCard>
          <SectionCard title="Employer activity">
            <ActivityList activity={detail.activity} />
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
