import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ActionForm } from "@/components/admin/action-form";
import { checkEntryFields } from "@/components/admin/partner-trust/check-entry-fields";
import { ComplaintsTable } from "@/components/admin/partner-trust/complaints-table";
import { ListedActions } from "@/components/admin/partner-trust/listed-actions";
import { ReferralsTable } from "@/components/admin/partner-trust/referrals-table";
import { Callout, type CalloutTone } from "@/components/shared/callout";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { humanize } from "@/lib/format";
import { parsePage, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { PARTNER_CONDUCT } from "@/modules/partner-trust/conduct";
import { PARTNER_CHECK_STATE_HINTS, PARTNER_CHECK_STATE_LABELS, PARTNER_CHECK_STATE_TONES, REFERRAL_FUNNEL_LABELS } from "@/modules/partner-trust/labels";
import { PARTNER_TRUST_PATH, partnerTrustHref } from "@/modules/partner-trust/links";
import { getPartnerTrust, listConductAcceptances, listPartnerComplaints, listPartnerReferrals } from "@/modules/partner-trust/queries";
import { REFERRAL_FUNNEL_STEPS, type PartnerCheckState } from "@/modules/partner-trust/rules";
import { referralFilterSchema } from "@/modules/partner-trust/schemas";
import { savePartnerCheckEntryAction } from "@/modules/partner-trust/actions";
import { requireFeature } from "@/modules/settings/feature-gate";

import { isUuid, staffTimeZone } from "../../../pipeline/_shared/server";
import { PartnerTabs } from "../../_components/partner-tabs";

export const metadata: Metadata = { title: "Partner trust" };

const CHECK_CALLOUT_TONES: Record<PartnerCheckState | "none", CalloutTone> = { shown: "success", hidden: "neutral", not_verified: "warning", none: "info" };

/**
 * One sourcing partner (partners.view): the referred candidates and their outcome, complaints and money demand
 * reports, the public check entry (add, edit, hide, show or remove with partners.manage) and code of conduct
 * acceptances. Candidate names need candidates.view; opening a ticket needs support.view.
 */
export default async function PartnerTrustDetailPage({ params, searchParams }: { params: Promise<{ organizationId: string }>; searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff(["partners.view", "partners.manage"], "any");
  await requireFeature("ops.partner_trust");
  const { organizationId } = await params;
  if (!isUuid(organizationId)) notFound();
  const query = await searchParams;
  const filter = referralFilterSchema.parse({ outcome: query.outcome });
  const trust = await getPartnerTrust(ctx, organizationId);
  if (!trust) notFound();
  const [referrals, complaints, acceptances] = await Promise.all([
    listPartnerReferrals(ctx, organizationId, filter, parsePage(query, { defaultSize: 50, maxSize: 100 })),
    listPartnerComplaints(ctx, organizationId),
    listConductAcceptances(ctx, organizationId),
  ]);
  const canManage = staffCan(ctx, "partners.manage");
  const timeZone = staffTimeZone(ctx);
  const state = trust.checkState ?? "none";
  const entry = trust.entry;
  const list = (values: string[]) => (values.length ? values.join(", ") : null);

  return (
    <div className="space-y-6">
      <PageHeader
        title={trust.name}
        description={`Sourcing partner. Organisation: ${humanize(trust.orgStatus)}${trust.deletedAt ? " (removed)" : ""}. Live from our records; internal, never share it with the partner.`}
        status={<StatusBadge tone={PARTNER_CHECK_STATE_TONES[state]}>{PARTNER_CHECK_STATE_LABELS[state]}</StatusBadge>}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Partners", href: "/admin/partners" }, { label: "Trust", href: PARTNER_TRUST_PATH }, { label: trust.name }]}
        actions={[{ label: "Organisation page", href: `/admin/organizations/${organizationId}`, variant: "outline" }]}
      />
      <PartnerTabs />

      {trust.openMoneyReports > 0 ? (
        <Callout tone="danger" title={trust.openMoneyReports === 1 ? "1 open money demand report" : `${trust.openMoneyReports} open money demand reports`}>
          A worker reported that this partner or one of its agents asked for money. Never tell the partner who reported. Read the report and call the worker back on an office number first.
        </Callout>
      ) : null}

      <StatGrid columns={4} className="xl:grid-cols-5">
        {REFERRAL_FUNNEL_STEPS.map((step) => (
          <StatCard key={step} label={REFERRAL_FUNNEL_LABELS[step].label} value={referrals.funnel[step]} hint={REFERRAL_FUNNEL_LABELS[step].hint} />
        ))}
      </StatGrid>

      <SectionCard id="referrals" title="Candidates referred" description="One row per submission, newest first. Outcomes use the same rules as partner performance." flush>
        <ReferralsTable data={referrals} pathname={partnerTrustHref(organizationId)} searchParams={query} timeZone={timeZone} filtered={Boolean(filter.outcome)} />
      </SectionCard>

      <SectionCard id="reports" title="Complaints and money reports" description="Reports from the Verify our staff page linked to this partner, and complaints or grievances about it." flush>
        <ComplaintsTable rows={complaints} canOpen={staffCan(ctx, "support.view")} timeZone={timeZone} />
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <SectionCard id="public-check" title="Public check" description="What workers see when they type one of these contacts on the Verify our staff page.">
          <div className="space-y-4">
            <Callout tone={CHECK_CALLOUT_TONES[state]}>{PARTNER_CHECK_STATE_HINTS[state]}</Callout>
            {canManage && !trust.deletedAt ? (
              entry ? (
                <ActionForm action={savePartnerCheckEntryAction} fields={checkEntryFields({ entry })} hidden={{ id: entry.id }} submitLabel="Save" testId="partner-check-form" />
              ) : (
                <ActionForm
                  action={savePartnerCheckEntryAction}
                  fields={checkEntryFields({ defaultName: trust.name })}
                  hidden={{ organizationId }}
                  submitLabel="Add to the public check"
                  testId="partner-check-form"
                />
              )
            ) : entry ? (
              <KeyValueList
                items={[
                  { label: "Public name", value: entry.publicName },
                  { label: "Area", value: entry.publicArea },
                  { label: "Official phone numbers", value: list(entry.identifiers.phone) },
                  { label: "Official email addresses", value: list(entry.identifiers.email) },
                  { label: "Partner ID card numbers", value: list(entry.identifiers.partner_id) },
                ]}
                emptyText="None"
              />
            ) : (
              <p className="text-sm text-muted-foreground">Someone who can manage partners adds the partner&apos;s contacts here.</p>
            )}
          </div>
        </SectionCard>
        <div className="space-y-6">
          {entry ? (
            <SectionCard title="Record">
              <div className="space-y-4">
                <KeyValueList
                  dense
                  items={[
                    { label: "Added", value: <DateText value={entry.createdAt} timeZone={timeZone} />, hint: entry.createdByName ? `by ${entry.createdByName}` : undefined },
                    { label: "Last changed", value: <DateText value={entry.updatedAt} timeZone={timeZone} />, hint: entry.updatedByName ? `by ${entry.updatedByName}` : undefined },
                  ]}
                />
                {canManage ? <ListedActions entryId={entry.id} isListed={entry.isListed} partnerName={entry.publicName} /> : null}
              </div>
            </SectionCard>
          ) : null}
        </div>
      </div>

      <SectionCard
        id="conduct"
        title="Code of conduct"
        description={`Every member who submits candidates accepts version ${PARTNER_CONDUCT.version} for themselves before their next submission. ${trust.conductAccepted} of ${trust.submittingMembers} active ${trust.submittingMembers === 1 ? "member who submits candidates has" : "members who submit candidates have"} accepted it.`}
        flush
      >
        <DataTable
          caption="Code of conduct acceptances"
          bordered={false}
          rows={acceptances}
          getRowId={(r) => r.id}
          columns={[
            { id: "member", header: "Member", primary: true, cell: (r) => r.memberName ?? "Former member" },
            { id: "name", header: "Typed name", cell: (r) => r.acceptedByName },
            {
              id: "version",
              header: "Version",
              cell: (r) => (
                <StatusBadge size="sm" tone={r.current ? "success" : "neutral"}>
                  {r.current ? `${r.version} (current)` : r.version}
                </StatusBadge>
              ),
            },
            { id: "at", header: "Accepted", cell: (r) => <DateText value={r.acceptedAt} mode="datetime" timeZone={timeZone} /> },
          ]}
          empty={<EmptyState size="sm" variant="plain" title="Nobody has accepted the code of conduct yet" description="Members are asked to accept it before they submit a candidate." />}
        />
      </SectionCard>
    </div>
  );
}
