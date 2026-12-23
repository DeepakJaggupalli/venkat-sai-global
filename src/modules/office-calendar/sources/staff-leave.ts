import "server-only";

import { STAFF_LEAVE_PART_SHORT } from "@/modules/staff-attendance/labels";
import { leaveForRange, loadOfficeWeek } from "@/modules/staff-attendance/queries";
import { workingDaysBetween } from "@/modules/staff-attendance/rules";

import { itemHref } from "../rules";
import type { CalendarItem, SourceQuery, SourceResult } from "../types";
import { capped } from "./shared";

/**
 * Approved staff leave (hr.leave_calendar; open to every staff member like /admin/leave). One all-day item per working
 * day of the leave inside the range. Only the name, the dates and the half day are read: never the kind or the reason.
 * The calendar link says "Staff leave" only.
 */
export async function loadStaffLeave(q: SourceQuery): Promise<SourceResult> {
  const [rows, week] = await Promise.all([leaveForRange(q.from, q.to, q.limit + 1), loadOfficeWeek()]);
  const items: CalendarItem[] = [];
  for (const r of rows) {
    const half = STAFF_LEAVE_PART_SHORT[r.part];
    const from = r.fromDate > q.from ? r.fromDate : q.from;
    const to = r.toDate < q.to ? r.toDate : q.to;
    for (const day of workingDaysBetween(from, to, week)) {
      items.push({
        key: `staff_leave:${r.id}:${day}`,
        source: "staff_leave",
        type: "staff_leave",
        // One item per day: the day is part of the id so each calendar link entry gets its own UID.
        id: `${r.id}-${day}`,
        href: itemHref("staff_leave", {}),
        title: half ? `On leave: ${r.name} (half day)` : `On leave: ${r.name}`,
        feedTitle: "Staff leave",
        detail: half ? `On leave, ${half}` : "On leave",
        location: null,
        allDay: true,
        date: day,
        start: null,
        end: null,
        ownTimeZone: null,
        status: null,
      });
    }
  }
  const { rows: shown, truncated } = capped(items, q.limit);
  return { items: shown, truncated: truncated || rows.length > q.limit };
}
