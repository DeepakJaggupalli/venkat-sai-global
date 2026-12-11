import { Mail } from "lucide-react";
import type { Metadata } from "next";

import { ActionButton } from "@/components/admin/action-button";
import { EmailSettingsForm } from "@/components/admin/owner-report/email-settings-form";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { requireStaff } from "@/modules/identity/authz";
import { sendTestCopyAction } from "@/modules/owner-report/actions";
import { longDay } from "@/modules/owner-report/periods";
import { OWNER_REPORT_PATH, OWNER_REPORT_PERMISSION } from "@/modules/owner-report/schemas";
import { getEmailOverview } from "@/modules/owner-report/service";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Weekly report email" };

/**
 * The Monday email of the weekly report: anyone who can see the report sees who gets it and can send themselves a
 * test copy; changing it needs settings.manage. The email has counts only, built with each person's own permissions.
 */
export default async function OwnerReportEmailPage() {
  await requireFeature("reports.owner_weekly");
  const ctx = await requireStaff(OWNER_REPORT_PERMISSION);
  const overview = await getEmailOverview(ctx);
  const ready = overview.enabled && overview.recipients.some((r) => r.hasAccess);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Weekly report email"
        description="Every Monday morning (India time) the people chosen here get last week's main numbers by email and in their notifications, with a link to the full report."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Weekly report", href: OWNER_REPORT_PATH }, { label: "Email" }]}
        actions={[{ label: "Back to the report", href: OWNER_REPORT_PATH, variant: "outline" }]}
      />

      <SectionCard
        title="Now"
        action={
          <ActionButton action={sendTestCopyAction.bind(null, {})} icon={<Mail aria-hidden="true" />} testId="owner-report-test-copy">
            Send me a test copy now
          </ActionButton>
        }
      >
        <div className="space-y-4 text-sm" data-testid="owner-report-email-state">
          <p className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={overview.enabled ? "success" : "neutral"} dot>
              {overview.enabled ? "On" : "Off"}
            </StatusBadge>
            {ready ? <span>Next email: Monday {longDay(overview.nextMonday)}.</span> : <span className="text-muted-foreground">No email is sent until it is switched on and someone is chosen.</span>}
          </p>
          {overview.recipients.length ? (
            <div className="space-y-1">
              <p className="font-medium">Chosen people</p>
              <ul className="list-inside list-disc space-y-0.5">
                {overview.recipients.map((r) => (
                  <li key={r.id}>
                    {r.name}
                    {r.hasAccess ? null : <span className="text-muted-foreground"> (no longer has access; skipped)</span>}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-muted-foreground">Nobody is chosen yet.</p>
          )}
          <p className="text-muted-foreground">
            The email has counts only: no money amounts and no names. Each person gets only the sections they can open, worked out on the day it is sent. People can
            switch it off for themselves under their notification settings.
          </p>
          {overview.options ? null : <p className="text-muted-foreground">Ask an administrator to change who gets this email.</p>}
        </div>
      </SectionCard>

      {overview.options ? (
        <EmailSettingsForm
          enabled={overview.enabled}
          chosen={overview.recipients.map((r) => r.id)}
          options={overview.options}
        />
      ) : null}
    </div>
  );
}
