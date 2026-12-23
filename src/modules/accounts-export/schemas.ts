/**
 * Zod schemas of the accounts export (client-safe: no server imports). A period is one month ('YYYY-MM') or a date
 * range ('YYYY-MM-DD', inclusive) of at most ACCOUNTS_MAX_MONTHS calendar months; a reversed range is swapped.
 * Anything unreadable is dropped (the page then shows this month); a range that is too long is refused.
 */
import { z } from "zod";

import { isCalendarDay } from "@/lib/validation";
import { isMonth } from "@/modules/office-expenses/rules";

import { ACCOUNTS_MAX_MONTHS, ACCOUNTS_SHEETS, monthsInRange } from "./rules";

// Years 1900 to 2099 only, so a crafted value never reaches Postgres as an invalid date.
const optionalDay = z.string().trim().regex(/^(?:19|20)\d{2}-\d{2}-\d{2}$/).refine(isCalendarDay).optional().catch(undefined);
const optionalMonth = z.string().trim().refine(isMonth).optional().catch(undefined);

export const ACCOUNTS_RANGE_TOO_LONG = `Choose at most ${ACCOUNTS_MAX_MONTHS} months.`;

export const accountsPeriodSchema = z
  .object({ month: optionalMonth, from: optionalDay, to: optionalDay })
  .transform((v) => {
    // A range needs both days; one day alone is ignored.
    if (!v.from || !v.to) return { month: v.month, from: undefined, to: undefined };
    return v.from > v.to ? { month: undefined, from: v.to, to: v.from } : { month: undefined, from: v.from, to: v.to };
  })
  .refine((v) => !v.from || !v.to || monthsInRange(v.from, v.to) <= ACCOUNTS_MAX_MONTHS, { message: ACCOUNTS_RANGE_TOO_LONG, path: ["to"] });
export type AccountsPeriodParams = z.output<typeof accountsPeriodSchema>;

/** Download: the period, the sheets ticked (none = every sheet the viewer may have) and the format. */
export const accountsDownloadSchema = z.object({
  period: accountsPeriodSchema,
  sheets: z.array(z.enum(ACCOUNTS_SHEETS)).optional(),
  format: z.enum(["xlsx", "csv"]).default("xlsx"),
});
export type AccountsDownloadParams = z.output<typeof accountsDownloadSchema>;
