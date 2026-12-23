import type { Metadata } from "next";
import Link from "next/link";

import { RequestLeaveDialog } from "@/components/admin/staff-attendance/leave-dialogs";
import { DecideLeaveTable, MonthLeaveTable, MyLeaveTable, YearTotalsTable } from "@/components/admin/staff-attendance/leave-tables";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { ALLOWANCE_LINE, ATTENDANCE_FEATURE, ATTENDANCE_PATH, LEAVE_FEATURE, LEAVE_PATH, PRIVACY_LINE, SETTINGS_HREF, TEAM_PERMISSION } from "@/modules/staff-attendance/labels";
import { approvedLeaveInMonth, myLeave, pendingLeave, type PendingLeaveItem } from "@/modules/staff-attendance/queries";
import { daysText, monthLabel, monthOf, noticeHint } from "@/modules/staff-attendance/rules";
import { leaveTabSchema } from "@/modules/staff-attendance/schemas";

export const metadata: Metadata = { title: "Leave" };

type Tab = "mine" | "decide" | "month";

const tabHref = (tab: Tab) => (tab === "mine" ? LEAVE_PATH : `${LEAVE_PATH}?tab=${tab}`);

/**
 * /admin/leave (hr.leave; every staff member): ask for leave, my requests and this year's totals per kind, and the
 * approved leave of this month (names and dates). Managers (tasks.team) decide requests (never their own).
 */
export default async function LeavePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff();
  await requireFeature(LEAVE_FEATURE);
  const params = await searchParams;
  const team = staffCan(staff, TEAM_PERMISSION);
  const asked = leaveTabSchema.parse(sp(params, "tab"));
  const tab: Tab = asked === "decide" && !team ? "mine" : asked;

  const [mine, on, pending] = await Promise.all([myLeave(staff), enabledFeatures(), team ? pendingLeave(staff) : Promise.resolve<PendingLeaveItem[]>([])]);
  const month = monthOf(mine.today);
  const monthName = monthLabel(month);
  const approved = tab === "month" ? await approvedLeaveInMonth(staff, month) : [];
  const awaiting = pending.filter((r) => r.userId !== staff.user.id).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave"
        description="Ask for leave and see the decision. Managers approve or decline; approved leave shows on the office calendar as On leave."
        actions={[
          <RequestLeaveDialog key="ask" today={mine.today} maxDays={mine.maxDays} noticeLine={noticeHint(mine.today, mine.noticeDays)} />,
          ...(on.has(ATTENDANCE_FEATURE) ? [{ label: "Attendance", href: ATTENDANCE_PATH, variant: "outline" as const }] : []),
        ]}
      />

      <LinkTabs
        label="Leave views"
        activeHref={tabHref(tab)}
        items={[
          { href: tabHref("mine"), label: "My leave" },
          ...(team ? [{ href: tabHref("decide"), label: "Requests to decide", count: awaiting }] : []),
          { href: tabHref("month"), label: `Approved in ${monthName}` },
        ]}
      />

      {tab === "mine" ? (
        <>
          <SectionCard
            title={`My leave in ${mine.year}`}
            description={
              mine.allowance > 0
                ? `Approved: ${daysText(mine.totals.approved)} of ${daysText(mine.allowance)} for the year. ${ALLOWANCE_LINE}`
                : `Approved: ${daysText(mine.totals.approved)}${mine.totals.pending ? `; waiting for a decision: ${daysText(mine.totals.pending)}` : ""}.`
            }
            flush
          >
            <YearTotalsTable totals={mine.totals} year={mine.year} />
          </SectionCard>
          <SectionCard title="My requests" description="You can cancel a request while it waits, or approved leave that has not started." flush>
            <MyLeaveTable rows={mine.requests} today={mine.today} />
          </SectionCard>
        </>
      ) : tab === "decide" ? (
        <SectionCard title="Requests to decide" description="Oldest first. The reason is seen only by the staff member and managers. Nothing is approved automatically." flush>
          <DecideLeaveTable rows={pending} viewerId={staff.user.id} />
        </SectionCard>
      ) : (
        <SectionCard title={`Approved leave in ${monthName}`} description={team ? "Everyone's approved leave this month. Kinds are shown to managers only." : "Everyone's approved leave this month: names and dates."} flush>
          <MonthLeaveTable rows={approved} monthName={monthName} showKind={team} />
        </SectionCard>
      )}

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
