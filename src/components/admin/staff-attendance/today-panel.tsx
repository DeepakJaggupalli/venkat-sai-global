import { LogIn, LogOut } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { checkInAction, checkOutAction } from "@/modules/staff-attendance/actions";
import { STAFF_LEAVE_PART_SHORT } from "@/modules/staff-attendance/labels";
import type { MyToday } from "@/modules/staff-attendance/queries";
import { clockTime, dayLabel, formatDuration, teamDayState, workedMinutes } from "@/modules/staff-attendance/rules";

import { DayStateBadge, LateBadge } from "./status";

/** One line saying where the signed-in staff member stands today, and the one button that applies. */
export function TodayPanel({ today }: { today: MyToday }) {
  const { record, zone } = today;
  const inAt = record?.checkInAt ?? null;
  const outAt = record?.checkOutAt ?? null;
  const worked = workedMinutes(inAt, outAt);
  const half = today.leave ? STAFF_LEAVE_PART_SHORT[today.leave.part] : "";

  let line: string;
  if (inAt && outAt) line = `Checked in at ${clockTime(inAt, zone)}, checked out at ${clockTime(outAt, zone)}${worked !== null ? ` (${formatDuration(worked)})` : ""}.`;
  else if (inAt) line = `Checked in at ${clockTime(inAt, zone)}. Press Check out when you leave.`;
  else if (today.leave) line = half ? `You are on leave today (${half}).` : "You are on leave today.";
  else if (!today.working) line = "The office is closed today. Check in only if you are working.";
  else line = "You have not checked in today.";

  return (
    <div className="flex flex-wrap items-center justify-between gap-3" data-testid="attendance-today">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">{dayLabel(today.today)}</p>
        <div className="flex flex-wrap items-center gap-2">
          <DayStateBadge state={teamDayState({ checkInAt: inAt, checkOutAt: outAt, onLeave: Boolean(today.leave) })} />
          {today.lateMinutes ? <LateBadge minutes={today.lateMinutes} /> : null}
        </div>
        <p className="text-sm">{line}</p>
      </div>
      {!inAt ? (
        <ActionButton action={checkInAction.bind(null, {})} variant="default" size="default" icon={<LogIn aria-hidden="true" />} testId="check-in">
          Check in
        </ActionButton>
      ) : !outAt ? (
        <ActionButton action={checkOutAction.bind(null, {})} variant="outline" size="default" icon={<LogOut aria-hidden="true" />} testId="check-out">
          Check out
        </ActionButton>
      ) : null}
    </div>
  );
}
