import "server-only";

import { listHolidays, officeZone } from "@/modules/office-hours/queries";
import { formatOfficeTime } from "@/modules/office-hours/rules";
import { zonedDay } from "@/modules/time-converter/zones";

import { itemHref, itemLinked, OFFICE_CALENDAR_PATH } from "../rules";
import type { CalendarItem, SourceQuery, SourceResult } from "../types";
import { capped } from "./shared";

/**
 * Office closed days and special hours (ops.calendar_holidays; office_holidays through the office-hours module's own
 * listHolidays, so the holiday rules live in one place). One all-day item on the holiday's date, which is a day in the
 * office time zone. Holiday names and notes are public office text (the contact page lists them), so the calendar link
 * carries the name too. Items link to Office hours only for viewers with settings.view.
 */
export async function loadOfficeHolidays(q: SourceQuery): Promise<SourceResult> {
  const today = zonedDay(q.now, officeZone());
  // "past" holds the latest 50 earlier dates (the office-hours list): plenty for a range a few months back.
  const [upcoming, past] = await Promise.all([q.to >= today ? listHolidays("upcoming") : [], q.from < today ? listHolidays("past") : []]);
  const linked = itemLinked("office_holiday", q.ctx.permissions);
  const rows = [...past, ...upcoming].filter((r) => r.day >= q.from && r.day <= q.to).sort((a, b) => a.day.localeCompare(b.day));
  const { rows: shown, truncated } = capped(rows, q.limit);
  return {
    truncated,
    items: shown.map((r): CalendarItem => {
      const label =
        r.kind === "special_hours" && r.opensAt && r.closesAt ? `Special hours: ${r.name}, ${formatOfficeTime(r.opensAt)} to ${formatOfficeTime(r.closesAt)}` : `Closed: ${r.name}`;
      return {
        key: `office_holiday:${r.id}`,
        source: "office_holiday",
        type: "office_holiday",
        id: r.id,
        href: linked ? itemHref("office_holiday", {}) : OFFICE_CALENDAR_PATH,
        linked,
        title: label,
        feedTitle: label,
        detail: r.note,
        location: null,
        allDay: true,
        date: r.day,
        start: null,
        end: null,
        ownTimeZone: null,
        status: null,
      };
    }),
  };
}
