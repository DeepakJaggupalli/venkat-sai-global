import type { Metadata } from "next";

import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { env } from "@/lib/env";
import { requireStaff } from "@/modules/identity/authz";
import { pushPublicKey } from "@/modules/push/service";
import { loadPhoneAlerts, STAFF_PUSH_LABELS, staffPushEventsFor } from "@/modules/push/staff-alerts";
import { getSettings } from "@/modules/settings";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

import { PhoneAlertsForm } from "./_components/phone-alerts-form";

export const metadata: Metadata = { title: "Phone alerts" };

function configuredKey(): string | null {
  try {
    return pushPublicKey();
  } catch {
    return null;
  }
}

const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;

/**
 * /admin/phone-alerts: every active staff member turns on push alerts on their own phones and picks events (only the
 * events their permissions allow). Switch notifications.staff_push; without the push keys the page explains that
 * alerts are not set up and shows no controls.
 */
export default async function PhoneAlertsPage() {
  const ctx = await requireStaff();
  await requireFeature("notifications.staff_push");
  const publicKey = configuredKey();
  const events = staffPushEventsFor(ctx);
  const [state, quietOn, quiet] = await Promise.all([
    loadPhoneAlerts(ctx),
    featureOn("notifications.quiet_hours"),
    getSettings(["notifications.quiet_hours_start", "notifications.quiet_hours_end"]),
  ]);
  const start = quiet["notifications.quiet_hours_start"];
  const end = quiet["notifications.quiet_hours_end"];
  const quietNote =
    quietOn && start !== end ? `Quiet hours: alerts that arrive between ${hour(start)} and ${hour(end)} (office time) come when quiet hours end. Urgent help requests always come at once.` : null;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="Phone alerts"
        description="Get a notification on your phone the moment something new arrives from the website, so nobody waits for a reply."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Phone alerts" }]}
      />
      {!publicKey ? (
        <Callout tone="neutral" title="Phone alerts are not set up yet">
          The website does not have its push keys yet, so phones cannot get alerts. Ask the administrator to add them.
        </Callout>
      ) : events.length === 0 ? (
        <EmptyState title="No alerts for your role" description="Phone alerts cover new CVs, call-backs, help requests, requirements and documents. Your role does not include any of these." />
      ) : (
        <PhoneAlertsForm
          publicKey={publicKey}
          events={events.map((key) => ({ key, ...STAFF_PUSH_LABELS[key] }))}
          picked={state.events}
          devices={state.devices}
          maxDevices={state.maxDevices}
          quietNote={quietNote}
          timeZone={ctx.user.timezone ?? env().DEFAULT_TIMEZONE}
        />
      )}
    </div>
  );
}
