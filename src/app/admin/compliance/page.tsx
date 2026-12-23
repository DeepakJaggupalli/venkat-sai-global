import { Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ComplianceItemForm, type ComplianceFormData } from "@/components/admin/compliance/compliance-item-form";
import { ComplianceItemsTable } from "@/components/admin/compliance/compliance-items-table";
import { listStaffOptions } from "@/components/admin/queries";
import { Callout } from "@/components/shared/callout";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { sp, type SearchParams } from "@/lib/http";
import { COMPLIANCE_FEATURE, COMPLIANCE_MANAGE, COMPLIANCE_PATH, COMPLIANCE_REMINDERS_FEATURE, COMPLIANCE_VIEW, LIST_LIMIT, OWNER_DATES_RULE } from "@/modules/compliance/labels";
import { listComplianceItems } from "@/modules/compliance/queries";
import { COMPLIANCE_TABS, complianceTabSchema, type ComplianceTab } from "@/modules/compliance/schemas";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { currencyOptions } from "@/modules/taxonomy/queries";

import { SettingsGroupCard } from "../settings/_components/settings-group-card";
import { loadSettingStates } from "../settings/_lib/settings-admin";

export const metadata: Metadata = { title: "Compliance calendar" };

const TAB_LABELS: Record<ComplianceTab, string> = { upcoming: "Upcoming", overdue: "Overdue", done: "Done and not needed" };
const tabHref = (tab: ComplianceTab) => (tab === "upcoming" ? COMPLIANCE_PATH : `${COMPLIANCE_PATH}?tab=${tab}`);

/**
 * /admin/compliance — the company's own compliance dates (registration renewal, GST, trade licence, insurance, bank
 * guarantee and others) with the dates, references and links the owner sets. settings.view reads, settings.manage
 * writes. The system never states a legal due date itself.
 */
export default async function CompliancePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("settings.view");
  await requireFeature(COMPLIANCE_FEATURE);
  const tab = complianceTabSchema.parse(sp(await searchParams, "tab"));
  const canManage = staffCan(ctx, COMPLIANCE_MANAGE);
  const [list, owners, currencies, settingStates, on] = await Promise.all([
    listComplianceItems(ctx, tab),
    canManage ? listStaffOptions({ permission: COMPLIANCE_VIEW }) : Promise.resolve([]),
    canManage ? currencyOptions() : Promise.resolve([]),
    loadSettingStates(["compliance.remind_days"]),
    enabledFeatures(),
  ]);
  const data: ComplianceFormData = { owners, currencies, remindDays: list.remindDays, today: list.today };
  const calendarOn = on.has("ops.compliance_calendar_dates");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Compliance calendar"
        description="The company's own dates to keep: registration renewal, GST, trade licence, insurance, bank guarantee and anything else, with the person in charge."
        actions={
          canManage
            ? [
                <ActionDialog
                  key="add"
                  title="Add a compliance date"
                  size="lg"
                  trigger={
                    <Button>
                      <Plus aria-hidden="true" />
                      Add date
                    </Button>
                  }
                >
                  <ComplianceItemForm data={data} />
                </ActionDialog>,
              ]
            : undefined
        }
      />

      <Callout tone="info" title="Your dates, from your papers">
        {OWNER_DATES_RULE}
      </Callout>
      {on.has(COMPLIANCE_REMINDERS_FEATURE) ? null : (
        <Callout tone="warning" title="Reminders are switched off">
          No reminders are sent while Compliance calendar reminders is off in Settings, Modules. The dates stay here.
        </Callout>
      )}

      <LinkTabs label="Compliance dates" activeHref={tabHref(tab)} items={COMPLIANCE_TABS.map((t) => ({ href: tabHref(t), label: TAB_LABELS[t], count: list.counts[t] }))} />

      {list.truncated ? (
        <Callout tone="info" title={`Showing the first ${LIST_LIMIT} dates`}>
          Mark finished dates done to keep this list short.
        </Callout>
      ) : null}

      <SectionCard
        title={TAB_LABELS[tab]}
        description={
          <>
            Open dates show as due from their reminder days before the date ({list.remindDays} days unless the date sets its own).
            {calendarOn ? (
              <>
                {" "}
                They also show on the{" "}
                <Link href="/admin/calendar" className="font-medium text-foreground underline underline-offset-4">
                  office calendar
                </Link>
                .
              </>
            ) : null}
          </>
        }
        flush
      >
        <ComplianceItemsTable items={list.items} tab={tab} data={data} canManage={canManage} />
      </SectionCard>

      <SettingsGroupCard
        group="Compliance"
        title="Compliance reminder settings"
        description="How many days before a date the reminders start, unless the date sets its own."
        keys={["compliance.remind_days"]}
        states={settingStates}
        canEdit={staffCan(ctx, "settings.manage")}
        currencies={[]}
        countries={[]}
      />
    </div>
  );
}
