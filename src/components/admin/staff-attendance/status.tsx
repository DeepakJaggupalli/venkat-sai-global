import { AlarmClock, CalendarOff, CircleCheck, CircleDashed, CircleSlash, Clock, LogOut, PencilLine } from "lucide-react";
import type { ReactNode } from "react";

import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import type { StaffLeaveKind, StaffLeavePart, StaffLeaveStatus } from "@/db/schema/staff-attendance";
import { STAFF_LEAVE_KIND_LABELS, STAFF_LEAVE_PART_SHORT, STAFF_LEAVE_STATUS_LABELS, TEAM_DAY_STATE_LABELS, type TeamDayState } from "@/modules/staff-attendance/labels";
import { formatDuration } from "@/modules/staff-attendance/rules";

/** Status chips of attendance and leave: always text plus an icon, never colour alone. */

const DAY_STATE: Record<TeamDayState, { tone: Tone; icon: ReactNode }> = {
  in: { tone: "success", icon: <CircleCheck aria-hidden="true" /> },
  out: { tone: "neutral", icon: <LogOut aria-hidden="true" /> },
  on_leave: { tone: "info", icon: <CalendarOff aria-hidden="true" /> },
  not_in: { tone: "warning", icon: <Clock aria-hidden="true" /> },
};

export function DayStateBadge({ state }: { state: TeamDayState }) {
  const s = DAY_STATE[state];
  return (
    <StatusBadge tone={s.tone} icon={s.icon} size="sm">
      {TEAM_DAY_STATE_LABELS[state]}
    </StatusBadge>
  );
}

export function LateBadge({ minutes }: { minutes: number }) {
  return (
    <StatusBadge tone="warning" icon={<AlarmClock aria-hidden="true" />} size="sm">
      Late by {formatDuration(minutes)}
    </StatusBadge>
  );
}

export function CorrectedBadge() {
  return (
    <StatusBadge tone="neutral" icon={<PencilLine aria-hidden="true" />} size="sm">
      Corrected
    </StatusBadge>
  );
}

const LEAVE_STATUS: Record<StaffLeaveStatus, { tone: Tone; icon: ReactNode }> = {
  pending: { tone: "warning", icon: <CircleDashed aria-hidden="true" /> },
  approved: { tone: "success", icon: <CircleCheck aria-hidden="true" /> },
  declined: { tone: "danger", icon: <CircleSlash aria-hidden="true" /> },
  cancelled: { tone: "neutral", icon: <CircleSlash aria-hidden="true" /> },
};

export function LeaveStatusBadge({ status }: { status: StaffLeaveStatus }) {
  const s = LEAVE_STATUS[status];
  return (
    <StatusBadge tone={s.tone} icon={s.icon} size="sm">
      {STAFF_LEAVE_STATUS_LABELS[status]}
    </StatusBadge>
  );
}

/** Leave, late, corrected and the day note of one row. */
export function DayNotes({ leave, lateMinutes, correctedAt, note }: { leave: { kind: StaffLeaveKind; part: StaffLeavePart } | null; lateMinutes: number | null; correctedAt: Date | null; note: string | null }) {
  const half = leave ? STAFF_LEAVE_PART_SHORT[leave.part] : "";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {leave ? (
        <span className="text-sm">
          {STAFF_LEAVE_KIND_LABELS[leave.kind]}
          {half ? `, ${half}` : ""}
        </span>
      ) : null}
      {lateMinutes ? <LateBadge minutes={lateMinutes} /> : null}
      {correctedAt ? <CorrectedBadge /> : null}
      {note ? <span className="text-sm text-muted-foreground">{note}</span> : null}
    </div>
  );
}
