import { BadgeCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";
import { confirmsSummary, STAFF_VERIFICATION_STATE_LABELS, STAFF_VERIFICATION_STATE_TONES } from "@/modules/staff-check/labels";
import { FRAUD_REPORT_QUEUE_HREF, STAFF_CHECK_NEW_HREF, staffCheckAdminHref, VERIFY_STAFF_PATH } from "@/modules/staff-check/links";
import { countOpenFraudReports, listStaffVerifications, officeContacts } from "@/modules/staff-check/queries";

export const metadata: Metadata = { title: "Verify our staff" };

/**
 * Verify our staff (users.view): the team members the public check on /verify-staff confirms, the office contacts it
 * confirms for everyone, and the open fake job reports (support.view). Changes need users.manage.
 */
export default async function StaffCheckPage() {
  const ctx = await requireStaff("users.view");
  const [items, contact, openReports, publicOn] = await Promise.all([listStaffVerifications(ctx), officeContacts(), countOpenFraudReports(ctx), featureOn("site.staff_check")]);
  const canManage = staffCan(ctx, "users.manage");

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="site.staff_check" />
      <PageHeader
        title="Verify our staff"
        description="Workers can check on the public Verify our staff page whether a phone number, email or staff ID card number that contacted them belongs to our team. The page shows only the public name and role you enter here, and only while the person is shown and their staff account is active. Their contacts are never listed; they only confirm an exact match."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Verify our staff" }]}
        actions={[
          ...(canManage ? [{ label: "Add team member", href: STAFF_CHECK_NEW_HREF }] : []),
          // The public page is a 404 while the switch is off.
          ...(publicOn ? [{ label: "Open the public page", href: VERIFY_STAFF_PATH, variant: "outline" as const, external: true }] : []),
        ]}
      />
      <DataTable
        caption="Team members the public check confirms"
        rows={items}
        getRowId={(r) => r.id}
        rowHref={(r) => staffCheckAdminHref(r.id)}
        rowLabel={(r) => `Open ${r.publicName}`}
        columns={[
          {
            id: "name",
            header: "Team member",
            primary: true,
            cell: (r) => (
              <div className="min-w-0">
                <p className="font-medium text-foreground">{r.publicName}</p>
                {r.accountName !== r.publicName ? <p className="text-xs text-muted-foreground">Account: {r.accountName}</p> : null}
              </div>
            ),
          },
          { id: "role", header: "Role", cell: (r) => r.publicRole },
          { id: "confirms", header: "Confirms", cell: (r) => confirmsSummary(r.counts) },
          {
            id: "state",
            header: "Status",
            cell: (r) => (
              <StatusBadge size="sm" tone={STAFF_VERIFICATION_STATE_TONES[r.state]}>
                {STAFF_VERIFICATION_STATE_LABELS[r.state]}
              </StatusBadge>
            ),
          },
        ]}
        empty={
          <EmptyState
            icon={<BadgeCheck />}
            title="No team members listed"
            description={`${canManage ? "Add the people who call or message workers, with their agreement." : "Someone who can manage users adds team members here."} Until then, the public check confirms only the office contacts below and answers "Not found. Be careful." for everything else.`}
          />
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Office contacts" description="Confirmed for everyone as official office numbers and emails. Change them in Content, Site settings (contact).">
          <KeyValueList
            items={[
              { label: "Phone numbers", value: contact.phones.map((p) => p.display).join(", ") },
              { label: "WhatsApp", value: contact.whatsapp.display },
              { label: "Email addresses", value: contact.emails.join(", ") },
            ]}
          />
        </SectionCard>
        {openReports !== null ? (
          <SectionCard title="Fake job reports" description="Reports from the public page arrive on the support desk with the category Fake job or agent report.">
            <p className="font-heading text-3xl font-semibold text-foreground" data-testid="open-fraud-reports">
              {openReports}
            </p>
            <p className="text-sm text-muted-foreground">open {openReports === 1 ? "report" : "reports"}</p>
            <Link href={FRAUD_REPORT_QUEUE_HREF} className="mt-3 inline-block text-sm font-semibold text-teal-strong underline underline-offset-4">
              Open the reports on the support desk
            </Link>
          </SectionCard>
        ) : null}
      </div>
    </div>
  );
}
