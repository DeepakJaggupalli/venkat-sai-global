import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";

import { EmigratePermissionsTable } from "@/components/admin/compliance/emigrate-permissions-table";
import { Callout } from "@/components/shared/callout";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { sp, type SearchParams } from "@/lib/http";
import { COMPLIANCE_FEATURE, EMIGRATE_FEATURE, EMIGRATE_PERMISSIONS_PATH, EMIGRATE_REMINDERS_FEATURE, LIST_LIMIT, OWNER_DATES_RULE } from "@/modules/compliance/labels";
import { listEmigratePermissions } from "@/modules/compliance/queries";
import { PERMISSION_FILTERS, permissionFilterSchema, type PermissionFilter } from "@/modules/compliance/schemas";
import { guideSources } from "@/modules/country-guides/i18n";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

import { SettingsGroupCard } from "../settings/_components/settings-group-card";
import { loadSettingStates } from "../settings/_lib/settings-admin";

export const metadata: Metadata = { title: "eMigrate permissions" };

const FILTER_LABELS: Record<PermissionFilter, string> = { active: "In use", ending_soon: "Ending soon", expired: "Validity ended", closed: "Rejected or cancelled", all: "All" };
const filterHref = (f: PermissionFilter) => (f === "active" ? EMIGRATE_PERMISSIONS_PATH : `${EMIGRATE_PERMISSIONS_PATH}?view=${f}`);

/**
 * /admin/emigrate-permissions — every eMigrate demand / permission recorded on the requirements, with its validity and
 * the workers cleared against it (requirements.view). Edits happen on each requirement's card.
 */
export default async function EmigratePermissionsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("requirements.view");
  await requireFeature(EMIGRATE_FEATURE);
  const filter = permissionFilterSchema.parse(sp(await searchParams, "view"));
  const [list, settingStates, on] = await Promise.all([listEmigratePermissions(ctx, filter), loadSettingStates(["emigrate.warning_days"]), enabledFeatures()]);
  const emigrate = guideSources().emigrate;

  return (
    <div className="space-y-6">
      <PageHeader
        title="eMigrate permissions"
        description="The eMigrate demand and permission of each requirement, as recorded, with its validity and the workers cleared so far."
        actions={[
          <Button key="emigrate" asChild variant="outline">
            <a href={emigrate.url} target="_blank" rel="noopener noreferrer">
              {emigrate.label}
              <ExternalLink aria-hidden="true" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </Button>,
        ]}
      />

      <Callout tone="info" title="As recorded, never worked out">
        {OWNER_DATES_RULE} Workers cleared are counted from the emigration steps recorded in the medical and visa tracker and in mobilisation.
      </Callout>
      {!on.has(EMIGRATE_REMINDERS_FEATURE) ? (
        <Callout tone="warning" title="Reminders are switched off">
          No reminder is sent before a permission&apos;s validity ends while eMigrate permission reminders is off in Settings, Modules.
        </Callout>
      ) : !on.has(COMPLIANCE_FEATURE) ? (
        <Callout tone="warning" title="Reminders are paused">
          The daily reminder runs with the compliance calendar, which is off in Settings, Modules. Switch the compliance calendar on to get the eMigrate reminders.
        </Callout>
      ) : null}

      <LinkTabs label="Permission views" activeHref={filterHref(filter)} items={PERMISSION_FILTERS.map((f) => ({ href: filterHref(f), label: FILTER_LABELS[f], count: list.counts[f] }))} />

      {list.truncated ? (
        <Callout tone="info" title={`Showing the first ${LIST_LIMIT} permissions`}>
          Choose a narrower view to see the rest.
        </Callout>
      ) : null}

      <SectionCard title={FILTER_LABELS[filter]} description={`Ending soon = validity ends within ${list.warningDays} days.`} flush>
        <EmigratePermissionsTable rows={list.rows} filtered={filter !== "all"} />
      </SectionCard>

      <SettingsGroupCard
        group="Compliance"
        title="eMigrate reminder settings"
        description="How many days before a permission's validity ends it counts as ending soon and the reminder is sent."
        keys={["emigrate.warning_days"]}
        states={settingStates}
        canEdit={staffCan(ctx, "settings.manage")}
        currencies={[]}
        countries={[]}
      />
    </div>
  );
}
