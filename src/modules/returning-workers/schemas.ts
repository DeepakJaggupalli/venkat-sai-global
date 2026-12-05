/**
 * Returning workers forms (client-safe zod schemas). The worker's form carries worker-return catalogue keys as
 * messages (the People Portal action translates them); the staff forms carry English.
 * Dates stay YYYY-MM-DD strings: the columns are calendar dates, so there is no time zone to round-trip.
 */
import { z } from "zod";

import { f, isCalendarDay } from "@/lib/validation";

import { MAX_COUNTRIES, MAX_TRADE_LENGTH, MAX_TRADES, RETURN_SITUATIONS, RETURN_TABS, STAFF_NOTE_MAX, STAFF_OUTCOME_VALUES, WORKER_NOTE_MAX } from "./rules";

type Messages = { situation: string; returnedOn: string; availableFrom: string; contractEndsOn: string; countries: string; trade: string; note: string };

const WORKER_MESSAGES: Messages = {
  situation: "errors.situation",
  returnedOn: "errors.returnedOn",
  availableFrom: "errors.availableFrom",
  contractEndsOn: "errors.contractEndsOn",
  countries: "errors.countries",
  trade: "errors.trade",
  note: "errors.note",
};

const STAFF_MESSAGES: Messages = {
  situation: "Choose where the worker is now",
  returnedOn: "Enter a valid day of return, not in the future",
  availableFrom: "Enter the first day the worker can start",
  contractEndsOn: "Enter the day the contract ends",
  countries: `Choose up to ${MAX_COUNTRIES} countries`,
  trade: `Enter 1 to ${MAX_TRADES} trades of up to ${MAX_TRADE_LENGTH} characters`,
  note: "This note is too long",
};

/** A browser counts a textarea line break as one character but sends CRLF: unify before the length is checked. */
const unifyLineBreaks = (value: unknown) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n") : value);

const optionalNote = (max: number, message: string) => z.preprocess(unifyLineBreaks, z.string().trim().max(max, message).optional());

/** <input type="date"> value kept as YYYY-MM-DD; impossible days (2026-02-31) are refused. */
const optionalDay = (message: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, message)
    .refine(isCalendarDay, message)
    .optional();

const toArray = (value: unknown) => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/** Country codes (ISO 3166-1 alpha-2), upper-cased and de-duplicated, at most MAX_COUNTRIES. */
const countryCodes = (message: string) =>
  z.preprocess(
    toArray,
    z
      .array(z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, message))
      .transform((codes) => [...new Set(codes)])
      .pipe(z.array(z.string()).max(MAX_COUNTRIES, message)),
  );

/** Trades: trimmed, blanks dropped, de-duplicated ignoring case, 1 to MAX_TRADES of at most MAX_TRADE_LENGTH characters. */
const trades = (message: string) =>
  z.preprocess(
    toArray,
    z
      .array(z.string().trim().max(MAX_TRADE_LENGTH, message))
      .transform((list) => {
        const seen = new Set<string>();
        return list.filter((trade) => {
          const key = trade.toLowerCase();
          if (!trade || seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      })
      .pipe(z.array(z.string()).min(1, message).max(MAX_TRADES, message)),
  );

function reportFields(m: Messages) {
  return {
    situation: f.enumOf(RETURN_SITUATIONS, m.situation),
    returnedOn: optionalDay(m.returnedOn),
    availableFrom: optionalDay(m.availableFrom),
    contractEndsOn: optionalDay(m.contractEndsOn),
    countryCodes: countryCodes(m.countries),
    trades: trades(m.trade),
  };
}

/** Back needs the first working day; abroad needs the contract end. */
function requireSituationDate(m: Messages) {
  return (value: { situation: (typeof RETURN_SITUATIONS)[number]; availableFrom?: string; contractEndsOn?: string }, ctx: z.RefinementCtx) => {
    if (value.situation === "back" && !value.availableFrom) ctx.addIssue({ code: "custom", path: ["availableFrom"], message: m.availableFrom });
    if (value.situation === "abroad" && !value.contractEndsOn) ctx.addIssue({ code: "custom", path: ["contractEndsOn"], message: m.contractEndsOn });
  };
}

/** The worker's report in the People Portal (/talent/next-job). The placement is found on the server, never sent. */
export const workerReturnSchema = z
  .object({ ...reportFields(WORKER_MESSAGES), note: optionalNote(WORKER_NOTE_MAX, WORKER_MESSAGES.note) })
  .superRefine(requireSituationDate(WORKER_MESSAGES));
export type WorkerReturnInput = z.output<typeof workerReturnSchema>;

/** Staff record the same from the CV page or the list after a call (the worker's own note is not editable). */
export const staffReturnSchema = z
  .object({ cvSubmissionId: f.uuid(), ...reportFields(STAFF_MESSAGES), staffNote: optionalNote(STAFF_NOTE_MAX, STAFF_MESSAGES.note) })
  .superRefine(requireSituationDate(STAFF_MESSAGES));
export type StaffReturnInput = z.output<typeof staffReturnSchema>;

/** Close a row with an outcome. Only "redeployed" may link the new CV journey; "expired" belongs to the daily task. */
export const closeReturnSchema = z
  .object({
    id: f.uuid(),
    outcome: f.enumOf(STAFF_OUTCOME_VALUES, "Choose what happened"),
    newCvSubmissionId: f.optionalUuid(),
    note: optionalNote(STAFF_NOTE_MAX, STAFF_MESSAGES.note),
  })
  .superRefine((value, ctx) => {
    if (value.newCvSubmissionId && value.outcome !== "redeployed") {
      ctx.addIssue({ code: "custom", path: ["newCvSubmissionId"], message: "Link a new application only when the worker was redeployed" });
    }
  });
export type CloseReturnInput = z.output<typeof closeReturnSchema>;

/** "Mark redeployed" from the list's new-application hint (a one-click button). */
export const markRedeployedSchema = z.object({ id: f.uuid(), newCvSubmissionId: f.uuid() });

/** Open a closed row again: the worker is available from this day. */
export const reopenReturnSchema = z.object({
  id: f.uuid(),
  availableFrom: z
    .string({ error: STAFF_MESSAGES.availableFrom })
    .regex(/^\d{4}-\d{2}-\d{2}$/, STAFF_MESSAGES.availableFrom)
    .refine(isCalendarDay, STAFF_MESSAGES.availableFrom),
});
export type ReopenReturnInput = z.output<typeof reopenReturnSchema>;

/** ?tab=&q=&country= on /admin/returning-workers: anything invalid falls back (the available tab, no filter). */
export const returningFiltersSchema = z.object({
  tab: z.enum(RETURN_TABS).catch("available"),
  q: z.string().trim().max(80).optional().catch(undefined),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional().catch(undefined),
});
export type ReturningFilters = z.output<typeof returningFiltersSchema>;
