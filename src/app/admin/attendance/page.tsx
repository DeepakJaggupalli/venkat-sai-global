import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/admin/action-form";
import { DownloadExcelButton } from "@/components/admin/download-excel-button";
import { CorrectDayDialog } from "@/components/admin/staff-attendance/correct-day-dialog";
import { MyDaysTable } from "@/components/admin/staff-attendance/my-days-table";
import { TeamTodayTable } from "@/components/admin/staff-attendance/team-today-table";
import { TodayPanel } from "@/components/admin/staff-attendance/today-panel";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import type { SelectOption } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import { STAFF_ATTENDANCE_NOTE_MAX } from "@/db/schema/staff-attendance";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { saveTodayNoteAction } from "@/modules/staff-attendance/actions";
import {
  ATTENDANCE_FEATURE,
  ATTENDANCE_PATH,
  ATTENDANCE_SHEET_FEATURE,
  ATTENDANCE_SHEET_PATH,
  LEAVE_FEATURE,
  LEAVE_PATH,
  PRIVACY_LINE,
  SETTINGS_HREF,
  TEAM_DAY_STATE_LABELS,
  TEAM_PERMISSION,
} from "@/modules/staff-attendance/labels";
import { myDays, myToday, staffChoices, teamToday } from "@/modules/staff-attendance/queries";
import { monthLabel, monthOf, shiftMonth } from "@/modules/staff-attendance/rules";
import { attendanceTabSchema, monthParamSchema } from "@/modules/staff-attendance/schemas";

export const metadata: Metadata = { title: "Attendance" };

type Tab = "mine" | "team";

function pageHref(tab: Tab, month: string | null): string {
  const query = new URLSearchParams();
  if (tab !== "mine") query.set("tab", tab);
  if (month) query.set("month", month);
  return query.size ? `${ATTENDANCE_PATH}?${query}` : ATTENDANCE_PATH;
}

/**
 * /admin/attendance (hr.attendance; every staff member): Check in / Check out, a note for today and my days of a
 * month. Managers (tasks.team) also see the team today, correct a day with a reason and download the month sheet.
 */
export default async function AttendancePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff();
  await requireFeature(ATTENDANCE_FEATURE);
  const params = await searchParams;
  const team = staffCan(staff, TEAM_PERMISSION);
  const tab: Tab = team ? attendanceTabSchema.parse(sp(params, "tab")) : "mine";
  const now = new Date();
  const [today, on] = await Promise.all([myToday(staff, now), enabledFeatures()]);
  const currentMonth = monthOf(today.today);
  const asked = monthParamSchema.parse(sp(params, "month"));
  const month = asked && asked <= currentMonth ? asked : currentMonth;
  const monthName = monthLabel(month);
  const monthParam = month === currentMonth ? null : month;
  const previous = shiftMonth(month, -1);
  const next = month < currentMonth ? shiftMonth(month, 1) : null;

  const [days, teamDay, staffOptions] = await Promise.all([
    tab === "mine" ? myDays(staff, month, now) : Promise.resolve(null),
    tab === "team" ? teamToday(staff, now) : Promise.resolve(null),
    tab === "team" ? staffChoices(staff) : Promise.resolve<SelectOption[]>([]),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Attendance"
        description="Check in when you start and check out when you leave, once each office day."
        actions={on.has(LEAVE_FEATURE) ? [{ label: "Leave", href: LEAVE_PATH, variant: "outline" as const }] : undefined}
      />

      {team ? (
        <LinkTabs
          label="Attendance views"
          activeHref={pageHref(tab, monthParam)}
          items={[
            { href: pageHref("mine", monthParam), label: "My days" },
            { href: pageHref("team", monthParam), label: "Team today" },
          ]}
        />
      ) : null}

      {tab === "mine" ? (
        <>
          <SectionCard title="Today">
            <div className="space-y-4">
              <TodayPanel today={today} />
              {today.record?.checkInAt ? (
                <ActionForm
                  action={saveTodayNoteAction}
                  fields={[
                    {
                      name: "note",
                      label: "Note for today",
                      defaultValue: today.record.note ?? "",
                      optional: true,
                      hint: `Up to ${STAFF_ATTENDANCE_NOTE_MAX} characters, for example "Field visit to the ITI in the morning". Managers can see it.`,
                    },
                  ]}
                  submitLabel="Save note"
                  submitVariant="outline"
                />
              ) : null}
            </div>
          </SectionCard>

          <nav aria-label="Choose a month" className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={pageHref("mine", previous)}>
                <ChevronLeft aria-hidden="true" />
                {monthLabel(previous)}
              </Link>
            </Button>
            {next ? (
              <Button asChild variant="outline" size="sm">
                <Link href={pageHref("mine", next === currentMonth ? null : next)}>
                  {monthLabel(next)}
                  <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            ) : null}
          </nav>

          <SectionCard title={`My days, ${monthName}`} description="Times are in the office time zone. A manager may correct a day; the change is marked." flush>
            <MyDaysTable rows={days?.rows ?? []} zone={today.zone} monthName={monthName} />
          </SectionCard>
        </>
      ) : teamDay ? (
        <SectionCard
          title="Team today"
          description={
            teamDay.working
              ? (["in", "out", "on_leave", "not_in"] as const).map((s) => `${TEAM_DAY_STATE_LABELS[s]}: ${teamDay.counts[s]}`).join(" · ")
              : "The office is closed today."
          }
          action={
            <div className="flex flex-wrap gap-2">
              <CorrectDayDialog staff={staffOptions.filter((o) => o.value !== staff.user.id)} today={today.today} />
              {on.has(ATTENDANCE_SHEET_FEATURE) ? (
                <DownloadExcelButton href={ATTENDANCE_SHEET_PATH} searchParams={{ month }} keys={["month"]} label={`Download ${monthName} (Excel)`} />
              ) : null}
            </div>
          }
          flush
        >
          <TeamTodayTable rows={teamDay.rows} zone={teamDay.zone} today={teamDay.today} viewerId={staff.user.id} />
        </SectionCard>
      ) : null}

      <p className="text-xs text-muted-foreground">
        {PRIVACY_LINE}
        {staffCan(staff, "settings.manage") ? (
          <>
            {" "}
            <Link href={SETTINGS_HREF} className="underline underline-offset-4">
              Attendance and leave settings
            </Link>
          </>
        ) : null}
      </p>
    </div>
  );
}
