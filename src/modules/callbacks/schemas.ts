import { z } from "zod";

import { CALLBACK_LANGUAGES, CALLBACK_OUTCOMES, CALLBACK_TIME_WINDOWS, CALLBACK_TOPICS } from "@/db/schema/callback-requests";
import { DEFAULT_LOCALE, LOCALES } from "@/i18n/config";
import { sp, type SearchParams } from "@/lib/http";
import { f, isCalendarDay } from "@/lib/validation";

import { CALLBACK_NAME_MAX, CALLBACK_NOTE_MAX, CALLBACK_TABS, CALLBACK_TRADE_MAX, type CallbackTab } from "./rules";

/**
 * Form schemas of "Request a call back" (client-safe). Error texts are English: the public form maps field names and
 * codes to its own translations; the Command Centre shows them as they are.
 */

/** Relative path of the page the form was opened from (as the enquiry form's sourcePage). */
const sourcePath = z
  .string()
  .trim()
  .max(300)
  .optional()
  .transform((v) => (v && v.startsWith("/") && !v.startsWith("//") ? v : undefined));

export const callbackRequestSchema = z.object({
  name: f.text({ label: "Your name", max: CALLBACK_NAME_MAX }),
  phone: f.phone(),
  timeWindow: f.enumOf(CALLBACK_TIME_WINDOWS, "Choose when we should call"),
  language: f.enumOf(CALLBACK_LANGUAGES, "Choose a language"),
  topic: f.enumOf(CALLBACK_TOPICS, "Choose what the call is about"),
  consentToContact: f.bool().refine((v) => v === true, { message: "Please agree that we may phone you about this request" }),
  locale: z.enum(LOCALES).catch(DEFAULT_LOCALE),
  sourcePage: sourcePath,
  /** Honeypot (hidden field): accepted, the service drops the request silently. */
  website: z.string().max(500).optional(),
});
export type CallbackRequestInput = z.output<typeof callbackRequestSchema>;

export const callbackIdSchema = z.object({ id: f.uuid() });

const dayString = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date").refine(isCalendarDay, "Enter a valid date");

/** Log a call. A follow-up needs the day and the window of the next call. */
export const callbackOutcomeSchema = z
  .object({
    id: f.uuid(),
    outcome: f.enumOf(CALLBACK_OUTCOMES, "Choose what happened on the call"),
    followUpDate: dayString.optional(),
    followUpWindow: f.enumOf(CALLBACK_TIME_WINDOWS).optional(),
    staffNote: f.optionalText(CALLBACK_NOTE_MAX),
  })
  .superRefine((v, ctx) => {
    if (v.outcome !== "follow_up") return;
    if (!v.followUpDate) ctx.addIssue({ code: "custom", path: ["followUpDate"], message: "Choose the day of the next call" });
    if (!v.followUpWindow) ctx.addIssue({ code: "custom", path: ["followUpWindow"], message: "Choose the time of the next call" });
  });
export type CallbackOutcomeInput = z.output<typeof callbackOutcomeSchema>;

/**
 * Make a CV from a request (or link the CV that already has this number). The form only agreed to one call, so keeping
 * the name and number on a CV needs the person's agreement on that call.
 */
export const callbackCvSchema = z.object({
  id: f.uuid(),
  tradeLabel: f.text({ label: "Trade", max: CALLBACK_TRADE_MAX }),
  agreed: f.bool().refine((v) => v, "Tick to confirm that the person agreed on the call that we keep their details for jobs"),
});
export type CallbackCvInput = z.output<typeof callbackCvSchema>;

export type CallbackListSearch = {
  tab: CallbackTab | null;
  topic: (typeof CALLBACK_TOPICS)[number] | null;
  language: (typeof CALLBACK_LANGUAGES)[number] | null;
  mine: boolean;
  q: string | null;
};

/** Queue search params (whitelisted; anything unknown is ignored). */
export function parseCallbackSearch(params: SearchParams): CallbackListSearch {
  const tab = z.enum(CALLBACK_TABS).safeParse(sp(params, "tab"));
  const topic = z.enum(CALLBACK_TOPICS).safeParse(sp(params, "topic"));
  const language = z.enum(CALLBACK_LANGUAGES).safeParse(sp(params, "language"));
  const q = sp(params, "q")?.trim().slice(0, 60) ?? null;
  return {
    tab: tab.success ? tab.data : null,
    topic: topic.success ? topic.data : null,
    language: language.success ? language.data : null,
    mine: sp(params, "mine") === "1",
    q: q || null,
  };
}
