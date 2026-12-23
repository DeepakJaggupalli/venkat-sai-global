/**
 * Online interviews with employers: switches, permission, labels, paths and the zod schemas of the staff forms
 * (client-safe: the card, the list page, the actions and the services share them).
 */
import { z } from "zod";

import type { FeatureKey } from "@/config/features";
import {
  ONLINE_INTERVIEW_JOIN_RESULTS,
  ONLINE_INTERVIEW_NOTE_MAX,
  ONLINE_INTERVIEW_URL_MAX,
  ONLINE_INTERVIEW_WORKER_JOINS,
  type OnlineInterviewJoinResult,
  type OnlineInterviewWorkerJoins,
} from "@/db/schema/online-interviews";
import { f } from "@/lib/validation";
import { BOOKINGS_ADMIN_PATH, BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";
import { isValidTimeZone } from "@/modules/recruitment/timezone";

/** The card, the list page and the actions need both: online interviews live on interview days. */
export const ONLINE_FEATURES = ["ops.online_interviews", "ops.interview_days"] as const satisfies readonly FeatureKey[];
/** The interview day page's permission (set up, times, call results, WhatsApp reminders). */
export const ONLINE_PERMISSION = BOOKINGS_PERMISSION;

export const ONLINE_ADMIN_PATH = "/admin/online-interviews";
export const slotAdminPath = (slotId: string) => `${BOOKINGS_ADMIN_PATH}/${slotId}`;

export const WORKER_JOINS_LABELS = {
  office: "At our office (staff help them join)",
  own_phone: "On their own phone (the link is on their entry pass)",
} as const satisfies Record<OnlineInterviewWorkerJoins, string>;

export const JOIN_RESULT_LABELS = { joined: "Joined", no_answer: "No answer", connection_problem: "Connection problem" } as const satisfies Record<OnlineInterviewJoinResult, string>;
export const JOIN_RESULT_TONE = { joined: "success", no_answer: "warning", connection_problem: "danger" } as const satisfies Record<OnlineInterviewJoinResult, "success" | "warning" | "danger">;

/** Contact name and email limits (CHECKs online_interviews_contact_chk / _email_chk) and the join note. */
export const CONTACT_NAME_MAX = 120;
export const EMPLOYER_EMAIL_MAX = 254;
/** Form field names of the times form: `times.<booking id>` (errors come back under the same name). */
export const TIME_FIELD_PREFIX = "times.";
/** No interview day has more people than seats (bookings MAX_SLOT_CAPACITY). */
const MAX_TIMES = 500;

const HHMM_INPUT = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export const detailsFormSchema = z.object({
  slotId: f.uuid(),
  meetingUrl: z
    .string({ error: "Paste the meeting link" })
    .trim()
    .max(ONLINE_INTERVIEW_URL_MAX, `Keep the link under ${ONLINE_INTERVIEW_URL_MAX} characters`)
    // The table's CHECK wants a lower-case "https://" (z.url accepts "HTTPS://" too).
    .regex(/^https:\/\//i, "Paste the full link, starting with https://")
    .transform((url) => `https://${url.slice("https://".length)}`)
    .pipe(z.url({ protocol: /^https$/, error: "Paste the full link, starting with https://" })),
  meetingNote: f.optionalText(ONLINE_INTERVIEW_NOTE_MAX),
  employerTimeZone: z
    .string({ error: "Choose the employer's time zone" })
    .trim()
    .refine((zone) => isValidTimeZone(zone), "Choose the employer's time zone from the list"),
  employerContactName: f.optionalText(CONTACT_NAME_MAX),
  employerEmail: f.optionalEmail().refine((v) => v === undefined || v.length <= EMPLOYER_EMAIL_MAX, "This email is too long"),
  workerJoins: f.enumOf(ONLINE_INTERVIEW_WORKER_JOINS, "Choose where the workers join"),
  minutesPerPerson: f.optionalInt({ min: 5, max: 120 }),
});
export type DetailsInput = z.output<typeof detailsFormSchema>;

/**
 * The times form posts `slotId` and one `times.<booking id>` per person ("HH:MM" from <input type="time">, blank to
 * clear). They are gathered into `times` so errors come back as `times.<booking id>`, the input's own name.
 */
export const timesFormSchema = z.preprocess(
  (raw) => {
    if (!raw || typeof raw !== "object") return raw;
    const entries = Object.entries(raw as Record<string, unknown>);
    const times = Object.fromEntries(entries.filter(([key]) => key.startsWith(TIME_FIELD_PREFIX)).map(([key, value]) => [key.slice(TIME_FIELD_PREFIX.length), value ?? null]));
    return { slotId: (raw as Record<string, unknown>).slotId, times };
  },
  z.object({
    slotId: f.uuid(),
    times: z
      .record(
        z.uuid(),
        z
          .string()
          .regex(HHMM_INPUT, "Enter a time like 09:30")
          .transform((v) => v.slice(0, 5))
          .nullable(),
      )
      .refine((times) => Object.keys(times).length <= MAX_TIMES, "Too many people in one form"),
  }),
);
export type TimesInput = z.output<typeof timesFormSchema>;

export const slotIdSchema = z.object({ slotId: f.uuid() });
export const bookingIdSchema = z.object({ bookingId: f.uuid() });
export const joinResultSchema = z.object({ bookingId: f.uuid(), result: z.enum(ONLINE_INTERVIEW_JOIN_RESULTS) });

export const listWhenSchema = z.object({ when: z.enum(["upcoming", "past"]).catch("upcoming") });
export type ListWhen = z.output<typeof listWhenSchema>["when"];
