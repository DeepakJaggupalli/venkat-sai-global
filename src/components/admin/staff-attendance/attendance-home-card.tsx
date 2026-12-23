import { UserCheck } from "lucide-react";
import Link from "next/link";

import { SectionCard } from "@/components/shared/section-card";
import { logger } from "@/lib/logger";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { ATTENDANCE_FEATURE, ATTENDANCE_HOME_CARD_FEATURE, ATTENDANCE_PATH, LEAVE_FEATURE, LEAVE_PATH, TEAM_PERMISSION } from "@/modules/staff-attendance/labels";
import { countPendingLeave, myToday } from "@/modules/staff-attendance/queries";

import { TodayPanel } from "./today-panel";

/**
 * Command Centre home: Check in / Check out for the signed-in staff member, and for managers the number of leave
 * requests waiting. Renders nothing unless hr.attendance and hr.attendance_home_card are on (the home page is then
 * exactly as before). A failed read hides the card rather than the home page.
 */
export async function AttendanceHomeCard({ staff }: { staff: StaffContext }) {
  const on = await enabledFeatures();
  if (!on.has(ATTENDANCE_FEATURE) || !on.has(ATTENDANCE_HOME_CARD_FEATURE)) return null;
  const manager = on.has(LEAVE_FEATURE) && staffCan(staff, TEAM_PERMISSION);
  const loaded = await Promise.all([myToday(staff), manager ? countPendingLeave(staff) : Promise.resolve(0)]).catch((error: unknown) => {
    logger.warn("Attendance home card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  });
  if (!loaded) return null;
  const [today, pending] = loaded;
  return (
    <SectionCard
      title="My attendance today"
      icon={<UserCheck aria-hidden="true" />}
      action={{ label: "My days", href: ATTENDANCE_PATH, variant: "ghost" }}
      footer={
        pending ? (
          <Link href={`${LEAVE_PATH}?tab=decide`} className="text-sm font-medium text-teal-strong underline underline-offset-4">
            {pending} leave {pending === 1 ? "request is" : "requests are"} waiting for a decision
          </Link>
        ) : undefined
      }
    >
      <TodayPanel today={today} />
    </SectionCard>
  );
}
