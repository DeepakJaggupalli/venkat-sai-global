/**
 * Office calendar: zod schemas for the page's search params and the calendar link forms (client-safe).
 */
import { z } from "zod";

import { f } from "@/lib/validation";
import { isIsoDate } from "@/modules/analytics/range";

import { CALENDAR_FEED_TYPES, CALENDAR_VIEWS, MAX_YEAR, MIN_YEAR } from "./rules";

const calendarDate = z.string().refine((value) => {
  if (!isIsoDate(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= MIN_YEAR && year <= MAX_YEAR;
});

/**
 * /admin/calendar?view=&date=&types=. Bad values fall back instead of failing: a bad view gives the month, a bad or
 * out-of-range date gives today (undefined), and the page turns `types` into kinds with parseTypesParam.
 */
export const calendarParamsSchema = z.object({
  view: z.enum(CALENDAR_VIEWS).catch("month"),
  date: calendarDate.optional().catch(undefined),
  types: z.string().max(200).optional().catch(undefined),
});
export type CalendarParams = z.output<typeof calendarParamsSchema>;

/** The kinds a calendar link carries (form field "types[]"). Help requests are never allowed. */
export const feedTypesSchema = z.object({
  types: f
    .stringArray()
    .pipe(z.array(z.enum(CALENDAR_FEED_TYPES, { error: "Choose kinds of dates from the list" })).min(1, "Choose at least one kind of date"))
    .transform((types) => [...new Set(types)]),
});
export type FeedTypesInput = z.output<typeof feedTypesSchema>;

/** An admin (users.security) stops someone's link. */
export const stopStaffLinkSchema = z.object({ feedId: f.uuid() });
export type StopStaffLinkInput = z.output<typeof stopStaffLinkSchema>;
