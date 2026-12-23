import "server-only";

import type { DbOrTx } from "@/db";
import type { StaffLeavePart } from "@/db/schema/staff-attendance";
import { notify, notifyStaff } from "@/modules/notifications";
import { isFeatureEnabled } from "@/modules/settings";

import { LEAVE_ALERTS_FEATURE, LEAVE_PATH, TEAM_PERMISSION } from "./labels";
import { daysText, leaveDatesText } from "./rules";

/**
 * Leave notices (hr.leave_alerts; the dispatcher also skips the events while the switch is off). Managers get the
 * name, the dates and the days only, never the kind or the reason; the requester gets the decision and the note.
 */

type LeaveDates = { fromDate: string; toDate: string; part: StaffLeavePart; days: number };

export async function notifyLeaveRequested(input: LeaveDates & { id: string; name: string }, tx: DbOrTx): Promise<void> {
  if (!(await isFeatureEnabled(LEAVE_ALERTS_FEATURE))) return;
  await notifyStaff(
    {
      event: "leave.requested",
      permission: TEAM_PERMISSION,
      data: { name: input.name, dates: leaveDatesText(input), days: daysText(input.days) },
      link: `${LEAVE_PATH}?tab=decide`,
      dedupeKey: `leave-requested:${input.id}`,
    },
    { tx },
  );
}

export async function notifyLeaveDecided(input: LeaveDates & { id: string; userId: string; approved: boolean; note: string | null }, tx: DbOrTx): Promise<void> {
  if (!(await isFeatureEnabled(LEAVE_ALERTS_FEATURE))) return;
  await notify(
    {
      event: "leave.decided",
      recipients: [{ userId: input.userId }],
      data: { decision: input.approved ? "approved" : "declined", dates: leaveDatesText(input), days: daysText(input.days), ...(input.note ? { note: input.note } : {}) },
      link: LEAVE_PATH,
      dedupeKey: `leave-decided:${input.id}`,
    },
    { tx },
  );
}
