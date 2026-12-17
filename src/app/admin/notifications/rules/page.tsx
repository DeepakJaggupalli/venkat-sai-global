import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { EventRuleForm } from "@/components/admin/notification-rules/event-rule-form";
import { ruleSummary } from "@/components/admin/notification-rules/rule-summary";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterPendingRegion, FilterScope, FilterSelect, SearchInput } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { SETTINGS, type SettingKey } from "@/config/settings";
import { env } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { CATEGORY_LABELS, NOTIFICATION_CATEGORY_KEYS } from "@/modules/notifications/catalog";
import { quietWindow } from "@/modules/notifications/rules";
import { listEventRules, listStaffRoleOptions, type EventRuleView } from "@/modules/notifications/rules-service";
import { pushPublicKey } from "@/modules/push/service";
import { getSettings } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { SettingsGroupCard } from "../../settings/_components/settings-group-card";
import { loadSettingStates } from "../../settings/_lib/settings-admin";
import { NotificationAdminTabs } from "../_components/section-tabs";

export const metadata: Metadata = { title: "Notification rules" };

const QUIET_GROUP = "Quiet hours";
const PHONE_GROUP = "Phone alerts";
const keysOf = (group: string) => (Object.keys(SETTINGS) as SettingKey[]).filter((key) => SETTINGS[key].group === group);
const QUIET_KEYS = keysOf(QUIET_GROUP);
const PHONE_KEYS = keysOf(PHONE_GROUP);

const filtersSchema = z.object({
  category: z.enum(NOTIFICATION_CATEGORY_KEYS).optional().catch(undefined),
  q: z.string().trim().max(100).optional().catch(undefined),
});

function hourText(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

function pushKeysSet(): boolean {
  try {
    return Boolean(pushPublicKey());
  } catch {
    return false;
  }
}

/**
 * /admin/notifications/rules: the office's rule per event (each channel Standard / On / Off, staff roles, wait for quiet
 * hours), the quiet hours and the phone alert limit. View and change: notifications.templates (the two settings groups
 * save with settings.manage, as every settings group). Shown while any of the three switches is on.
 */
export default async function NotificationRulesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("notifications.templates");
  const on = await enabledFeatures();
  const rulesOn = on.has("notifications.event_rules");
  const quietOn = on.has("notifications.quiet_hours");
  const pushOn = on.has("notifications.staff_push");
  if (!rulesOn && !quietOn && !pushOn) notFound();

  const filters = filtersSchema.parse(await searchParams);
  const canEditSettings = staffCan(ctx, "settings.manage");
  const [rules, roleOptions, states, quiet] = await Promise.all([
    rulesOn ? listEventRules(ctx) : Promise.resolve([] as EventRuleView[]),
    rulesOn ? listStaffRoleOptions() : Promise.resolve([]),
    loadSettingStates([...(quietOn ? QUIET_KEYS : []), ...(pushOn ? PHONE_KEYS : [])]),
    getSettings(["notifications.quiet_hours_start", "notifications.quiet_hours_end"]),
  ]);
  const timeZone = env().DEFAULT_TIMEZONE;
  const quietStart = quiet["notifications.quiet_hours_start"];
  const quietEnd = quiet["notifications.quiet_hours_end"];
  const quietUntil = quietOn ? quietWindow(new Date(), quietStart, quietEnd, timeZone) : null;
  const channelsOff = [!on.has("notifications.email") && "Email", !on.has("notifications.sms") && "SMS", !on.has("notifications.whatsapp") && "WhatsApp"].filter(Boolean) as string[];
  const roleNames = new Map(roleOptions.map((r) => [r.value, r.label]));

  const q = filters.q?.toLowerCase();
  const shown = rules.filter((r) => (!filters.category || r.category === filters.category) && (!q || r.label.toLowerCase().includes(q) || r.eventKey.includes(q)));
  const groups = new Map<string, EventRuleView[]>();
  for (const rule of shown) groups.set(rule.category, [...(groups.get(rule.category) ?? []), rule]);
  const savedCount = rules.filter((r) => r.saved).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification rules"
        description="Choose, per message, which channels are used and which staff roles get staff alerts, and when SMS and WhatsApp wait for the morning."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Notifications", href: "/admin/notifications" }, { label: "Rules" }]}
      />
      <NotificationAdminTabs canTemplates canLogs={staffCan(ctx, "notifications.logs")} />

      <Callout tone="neutral" title="Rules only narrow">
        A rule never sends a message to someone who turned that kind of message off, and never uses a channel that is switched off for the whole website.
        Required messages (security, legal and urgent help) can never be switched off.
        {channelsOff.length ? ` Switched off for the whole website now: ${channelsOff.join(", ")} (Settings, Modules).` : null}
      </Callout>

      {quietOn ? (
        <SettingsGroupCard
          group={QUIET_GROUP}
          title="Quiet hours"
          description={
            <>
              Office time ({timeZone}). {quietStart === quietEnd ? "Start and end are the same hour, so nothing is held." : `From ${hourText(quietStart)} to ${hourText(quietEnd)}, SMS, WhatsApp and phone push of non-urgent messages wait and go out when quiet hours end.`}{" "}
              {quietUntil ? (
                <>
                  Quiet hours now, until <DateText value={quietUntil} mode="datetime" timeZone={timeZone} />.
                </>
              ) : null}
              {canEditSettings ? null : " Changing these hours needs the permission to manage settings."}
            </>
          }
          keys={QUIET_KEYS}
          states={states}
          canEdit={canEditSettings}
          currencies={[]}
          countries={[]}
          timeZone={timeZone}
        />
      ) : null}

      {pushOn ? (
        <SettingsGroupCard
          group={PHONE_GROUP}
          title="Phone alerts for staff"
          description={
            <>
              Each staff member turns on alerts on their own phone and picks events on{" "}
              <Link href="/admin/phone-alerts" className="font-medium text-teal-strong underline underline-offset-4">
                Phone alerts
              </Link>
              . Alerts show the event and a reference code only, never a name or phone number.
              {pushKeysSet() ? null : " Phone push is not set up on the server yet (the push keys are missing), so no alerts are sent."}
            </>
          }
          keys={PHONE_KEYS}
          states={states}
          canEdit={canEditSettings}
          currencies={[]}
          countries={[]}
          timeZone={timeZone}
        />
      ) : null}

      {rulesOn ? (
        <FilterScope>
          <FilterBar paramKeys={["q", "category"]} search={<SearchInput label="Search messages" placeholder="Message name or key" />}>
            <FilterSelect param="category" label="Category" allLabel="All categories" options={NOTIFICATION_CATEGORY_KEYS.map((c) => ({ value: c, label: CATEGORY_LABELS[c].label }))} />
          </FilterBar>
          <p className="text-sm text-muted-foreground">
            {savedCount === 0 ? "Every message uses the standard settings." : `${savedCount} ${savedCount === 1 ? "message has" : "messages have"} its own rule.`}
          </p>
          <FilterPendingRegion>
            {shown.length === 0 ? (
              <EmptyState title="No messages match" description="Try another search or category." />
            ) : (
              <div className="space-y-6">
                {[...groups.entries()].map(([category, events]) => (
                  <SectionCard key={category} title={CATEGORY_LABELS[category as keyof typeof CATEGORY_LABELS]?.label ?? category} headingLevel="h2" flush>
                    <ul className="divide-y divide-border">
                      {events.map((rule) => {
                        const facts = ruleSummary(rule, roleNames, { quiet: quietOn, push: pushOn });
                        return (
                          <li key={rule.eventKey} className="px-5 py-3" data-testid={`rule-row-${rule.eventKey}`}>
                            <details className="group">
                              <summary className="flex cursor-pointer list-none flex-col gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 sm:flex-row sm:items-center sm:justify-between">
                                <span className="min-w-0">
                                  <span className="block font-medium text-foreground">{rule.label}</span>
                                  <span className="block text-xs text-muted-foreground">
                                    {rule.eventKey}
                                    {rule.updatedAt ? (
                                      <>
                                        {" "}
                                        · changed <DateText value={rule.updatedAt} mode="datetime" timeZone={timeZone} />
                                        {rule.updatedBy ? ` by ${rule.updatedBy}` : ""}
                                      </>
                                    ) : null}
                                  </span>
                                </span>
                                <span className="flex flex-wrap items-center gap-2">
                                  {rule.mandatory ? (
                                    <StatusBadge tone="neutral" size="sm">
                                      Always sent
                                    </StatusBadge>
                                  ) : null}
                                  {facts.length ? (
                                    facts.map((fact) => (
                                      <StatusBadge key={fact} tone="brand" size="sm">
                                        {fact}
                                      </StatusBadge>
                                    ))
                                  ) : (
                                    <StatusBadge tone="neutral" size="sm">
                                      Standard
                                    </StatusBadge>
                                  )}
                                  <span className="text-sm font-medium text-teal-strong underline underline-offset-4 group-open:hidden">Change</span>
                                  <span className="hidden text-sm font-medium text-teal-strong underline underline-offset-4 group-open:inline">Close</span>
                                </span>
                              </summary>
                              <div className="mt-4">
                                <EventRuleForm
                                  key={`${rule.eventKey}:${rule.updatedAt?.getTime() ?? 0}`}
                                  rule={rule}
                                  roleOptions={roleOptions}
                                  showQuiet={quietOn}
                                  showPush={pushOn}
                                />
                              </div>
                            </details>
                          </li>
                        );
                      })}
                    </ul>
                  </SectionCard>
                ))}
              </div>
            )}
          </FilterPendingRegion>
        </FilterScope>
      ) : null}
    </div>
  );
}
