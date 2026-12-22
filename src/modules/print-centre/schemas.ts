/**
 * Print centre filters (client-safe): the search params of /admin/print. Anything unexpected falls back to the default
 * (all sections, today minus print_centre.days_back to today plus print_centre.days_ahead, India dates); a range that
 * is upside down or longer than PRINT_RANGE_MAX_DAYS falls back too and says why.
 */
import { z } from "zod";

import { isCalendarDate } from "@/modules/bookings/schemas";
import { ISSUED_DOCUMENT_KINDS } from "@/modules/documents/content";
import { addDays } from "@/modules/training/rules";
import { daysBetween } from "@/modules/training/timetable";

import { PRINT_SECTION_KEYS, type PrintFilters } from "./registry";

export const PRINT_RANGE_MAX_DAYS = 92;
export const PRINT_SEARCH_MAX = 80;

const day = z.string().refine(isCalendarDate).optional().catch(undefined);

export const printSearchSchema = z.object({
  section: z.enum(PRINT_SECTION_KEYS).optional().catch(undefined),
  from: day,
  to: day,
  q: z
    .string()
    .trim()
    .max(PRINT_SEARCH_MAX)
    .optional()
    .catch(undefined)
    .transform((v) => v || undefined),
  kind: z.enum(ISSUED_DOCUMENT_KINDS).optional().catch(undefined),
});
export type PrintSearch = z.output<typeof printSearchSchema>;

export type PrintRangeDefaults = { today: string; daysBack: number; daysAhead: number };

/** The filters to use, and a message when the dates asked for could not be used. */
export function resolvePrintFilters(search: PrintSearch, defaults: PrintRangeDefaults): { filters: PrintFilters; problem: string | null } {
  const fallbackFrom = addDays(defaults.today, -defaults.daysBack);
  const fallbackTo = addDays(defaults.today, defaults.daysAhead);
  let from = search.from ?? fallbackFrom;
  let to = search.to ?? fallbackTo;
  // Only one end given: keep the other end at the default unless that turns the range upside down.
  if (search.from && !search.to && to < from) to = addDays(from, defaults.daysAhead);
  if (search.to && !search.from && from > to) from = addDays(to, -defaults.daysBack);
  let problem: string | null = null;
  if (to < from) problem = "The end date was before the start date, so the default dates are shown.";
  else if (daysBetween(from, to) >= PRINT_RANGE_MAX_DAYS) problem = `Choose at most ${PRINT_RANGE_MAX_DAYS} days at a time, so the default dates are shown.`;
  if (problem) {
    from = fallbackFrom;
    to = fallbackTo;
  }
  return { filters: { section: search.section ?? null, from, to, q: search.q ?? null, documentKind: search.kind ?? null }, problem };
}
