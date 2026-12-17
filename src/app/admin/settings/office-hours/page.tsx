import { CalendarPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionDialog } from "@/components/admin/action-dialog";
import { HolidayForm } from "@/components/admin/office-hours/holiday-form";
import { HolidaysList } from "@/components/admin/office-hours/holidays-list";
import { WeeklyHoursForm } from "@/components/admin/office-hours/weekly-hours-form";
import { OfficeHoursCard } from "@/components/public/office-hours/office-hours-card";
import { OpenNowBadge } from "@/components/public/office-hours/open-now-badge";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { getOfficeHours, listHolidays } from "@/modules/office-hours/queries";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

import { SETTINGS_CRUMB } from "../_components/settings-nav";
import { SettingsGroupCard } from "../_components/settings-group-card";
import { loadSettingStates } from "../_lib/settings-admin";

export const metadata: Metadata = { title: "Office hours" };

const MODULES_LINK = "font-medium underline underline-offset-4";

/**
 * Settings, Office hours (settings.view; changes need settings.manage; site.office_hours): the weekly hours, closed
 * days and special hours shown on /contact, the Open now badge preview (site.open_now) and the Office hours numbers.
 */
export default async function OfficeHoursPage() {
  const ctx = await requireStaff("settings.view");
  await requireFeature("site.office_hours");
  const canManage = staffCan(ctx, "settings.manage");
  const [office, upcoming, past, on, states] = await Promise.all([
    getOfficeHours(),
    listHolidays("upcoming"),
    listHolidays("past"),
    enabledFeatures(),
    loadSettingStates(["office.closing_soon_minutes", "office.holidays_ahead_days"]),
  ]);
  const badgeOn = on.has("site.open_now");
  const addDialog = (
    <ActionDialog
      key="add"
      title="Add a closed day or special hours"
      description="One row per date. The contact page lists dates within the days set below."
      trigger={
        <Button>
          <CalendarPlus aria-hidden="true" />
          Add a date
        </Button>
      }
    >
      <HolidayForm />
    </ActionDialog>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Office hours"
        description="The office week, closed days and special hours. The contact page shows them with Open now or Closed now, in office time."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, SETTINGS_CRUMB, { label: "Office hours" }]}
        actions={canManage ? [addDialog] : undefined}
      />

      <SectionCard title="What the contact page shows now" description={`Office time zone: ${office.zone}.`}>
        {office.set ? (
          <div className="space-y-4" data-testid="office-hours-preview">
            {badgeOn ? (
              <OpenNowBadge status={office.status} zone={office.zone} />
            ) : (
              <p className="text-sm text-muted-foreground">
                The Open now badge is switched off (
                <Link href="/admin/settings/modules" className={MODULES_LINK}>
                  Settings, Modules
                </Link>
                ).
              </p>
            )}
            <OfficeHoursCard weekly={office.weekly} today={office.today} listed={office.listed} zone={office.zone} className="max-w-md" />
          </div>
        ) : (
          <Callout tone="info" title="No weekly hours yet">
            The contact page shows the business hours text from Content, as before. Add the weekly hours below to show the office week and Open now.
          </Callout>
        )}
      </SectionCard>

      <SectionCard title="Weekly hours" description="Tick Closed for days the office does not open. Times are 24-hour, office time.">
        {canManage ? (
          <WeeklyHoursForm weekly={office.weekly} />
        ) : (
          <p className="text-sm text-muted-foreground">You can view the hours above. Changing them needs the settings.manage permission.</p>
        )}
      </SectionCard>

      <SectionCard title={`Closed days and special hours (${upcoming.length})`} description="From today on, soonest first. They replace the weekly hours on their date." flush={upcoming.length > 0}>
        {upcoming.length ? (
          <HolidaysList rows={upcoming} canManage={canManage} testId="office-holidays-upcoming" />
        ) : (
          <EmptyState variant="plain" title="No closed days or special hours coming up" description="The contact page uses the weekly hours every day." />
        )}
      </SectionCard>

      {past.length ? (
        <SectionCard title="Past dates" description="Kept as the office's record (the latest 50)." flush>
          <HolidaysList rows={past} canManage={canManage} testId="office-holidays-past" />
        </SectionCard>
      ) : null}

      <SettingsGroupCard
        group="Office hours"
        title="Contact page"
        description="When Closes soon shows, and how far ahead closed days and special hours are listed."
        keys={["office.closing_soon_minutes", "office.holidays_ahead_days"]}
        states={states}
        canEdit={canManage}
        currencies={[]}
        countries={[]}
      />
    </div>
  );
}
