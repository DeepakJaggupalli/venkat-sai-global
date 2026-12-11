/**
 * Walk-in token queue: labels, limits and zod schemas (client-safe: the desk forms, the door form and the services
 * share them). The pure queue logic is in ./rules.ts.
 */
import { z } from "zod";

import type { QueueDayStatus, QueueTokenSource, QueueTokenStatus } from "@/db/schema/walkin-queue";
import { f } from "@/lib/validation";
import { isCalendarDate } from "@/modules/bookings/schemas";

import { COUNTER_MAX, FIRST_NAME_MAX, parseCounters, QUEUE_TITLE_MAX, QUEUE_VENUE_MAX } from "./rules";

/**
 * Staff permission for the desk (/admin/queue): the bookings permission ("Schedule and record skill / trade
 * assessments"), because the same people run the test and interview days. Door phone numbers also need
 * candidates.view_contact (reveal, logged).
 */
export { BOOKINGS_PERMISSION as QUEUE_PERMISSION } from "@/modules/bookings/schemas";

export const QUEUE_ADMIN_PATH = "/admin/queue";

export const DAY_STATUS_LABELS = { open: "Open", closed: "Closed" } as const satisfies Record<QueueDayStatus, string>;
export const DAY_STATUS_TONE = { open: "success", closed: "neutral" } as const satisfies Record<QueueDayStatus, string>;

export const TOKEN_STATUS_LABELS = {
  waiting: "Waiting",
  called: "Called",
  served: "Served",
  no_show: "Did not come",
  skipped: "Skipped",
  not_seen: "Not seen",
  cancelled: "Cancelled",
} as const satisfies Record<QueueTokenStatus, string>;

export const TOKEN_STATUS_TONE = {
  waiting: "info",
  called: "brand",
  served: "success",
  no_show: "warning",
  skipped: "warning",
  not_seen: "neutral",
  cancelled: "neutral",
} as const satisfies Record<QueueTokenStatus, string>;

export const TOKEN_SOURCE_LABELS = {
  booking: "Booking",
  desk: "Walk-in at the desk",
  door: "Door QR",
} as const satisfies Record<QueueTokenSource, string>;

/** What the desk can do with one token (the allowed moves are in rules.ts TOKEN_TRANSITIONS). */
export const TOKEN_ACTIONS = ["served", "no_show", "skip", "call_again", "back_to_waiting", "cancel"] as const;
export type TokenAction = (typeof TOKEN_ACTIONS)[number];

export const TOKEN_ACTION_LABELS = {
  served: "Served",
  no_show: "Did not come",
  skip: "Skip",
  call_again: "Call again",
  back_to_waiting: "Back to waiting",
  cancel: "Cancel token",
} as const satisfies Record<TokenAction, string>;

/** The two signed links a day has (the ticket link belongs to one token and has no version). */
export const QUEUE_LINK_KINDS = ["display", "door"] as const;
export type QueueLinkKind = (typeof QUEUE_LINK_KINDS)[number];

const calendarDate = z
  .string({ error: "Choose the date" })
  .trim()
  .refine(isCalendarDate, "Choose a valid date");

/** Counters typed one per line ("Desk 1", "Room A"). */
const countersText = z.string({ error: "Type at least one counter or room" }).transform((text, ctx) => {
  const parsed = parseCounters(text);
  if ("error" in parsed) {
    ctx.addIssue({ code: "custom", message: parsed.error });
    return z.NEVER;
  }
  return parsed.counters;
});

const optionalTitle = z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), f.optionalText(QUEUE_TITLE_MAX));

/**
 * Open a queue for a date and place. The date window (today to QUEUE_DAYS_AHEAD days ahead, venue time) is checked by
 * the service, which knows the clock.
 */
export const queueDaySchema = z.object({
  date: calendarDate,
  venue: f.text({ label: "Place", max: QUEUE_VENUE_MAX }),
  title: optionalTitle,
  counters: countersText,
});
export type QueueDayInput = z.output<typeof queueDaySchema>;

/** Change the heading or the counters of an open queue (date and place stay). */
export const queueDayUpdateSchema = z.object({
  id: f.uuid(),
  title: optionalTitle,
  counters: countersText,
});
export type QueueDayUpdateInput = z.output<typeof queueDayUpdateSchema>;

export const dayIdSchema = z.object({ dayId: f.uuid() });

export const issueFromBookingSchema = z.object({
  dayId: f.uuid(),
  bookingId: z.uuid("Choose a booking from the list"),
});
export type IssueFromBookingInput = z.output<typeof issueFromBookingSchema>;

/** A walk-in typed at the desk: a staff booking is made (same limits as the bookings form), then the token. */
export const issueWalkinSchema = z.object({
  dayId: f.uuid(),
  slotId: z.uuid("Choose the test or interview the person came for"),
  name: f.text({ label: "Name", max: 120 }),
  phone: f.phone(),
  trade: f.text({ label: "Trade", max: 80 }),
  notes: f.optionalText(1000),
  consentToContact: f.bool().refine((v) => v === true, { message: "Confirm that the person agreed to be called or WhatsApped about this booking" }),
});
export type IssueWalkinInput = z.output<typeof issueWalkinSchema>;

const optionalSlot = z.preprocess((v) => (v === "" || v === null ? undefined : v), z.uuid().optional());

export const callNextSchema = z.object({
  dayId: f.uuid(),
  counter: z.string().trim().min(1).max(COUNTER_MAX),
  /** Only people for this slot (a counter running one interview or test). */
  slotId: optionalSlot,
});
export type CallNextInput = z.output<typeof callNextSchema>;

export const tokenActionSchema = z.object({
  dayId: f.uuid(),
  tokenId: f.uuid(),
  action: f.enumOf(TOKEN_ACTIONS),
});
export type TokenActionInput = z.output<typeof tokenActionSchema>;

/** Turn a door walk-in into a booking (the desk picks what the person came for). */
export const linkDoorTokenSchema = z.object({
  dayId: f.uuid(),
  tokenId: f.uuid(),
  slotId: z.uuid("Choose the test or interview the person came for"),
  trade: f.text({ label: "Trade", max: 80 }),
});
export type LinkDoorTokenInput = z.output<typeof linkDoorTokenSchema>;

export const renewLinkSchema = z.object({ dayId: f.uuid(), link: f.enumOf(QUEUE_LINK_KINDS) });
export type RenewLinkInput = z.output<typeof renewLinkSchema>;

export const doorOpenSchema = z.object({ dayId: f.uuid(), open: z.boolean() });

export const tokenRefSchema = z.object({ dayId: f.uuid(), tokenId: f.uuid() });

/** Letters (any script, with their marks), spaces, dots, apostrophes and hyphens; starts with a letter. */
const FIRST_NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;

/**
 * The door QR form (public). Field messages are replaced by the page's own language (the form shows one translated
 * message per field), so the English here is only for hand-made requests.
 */
export const doorTokenSchema = z.object({
  /** The signed door link from the page URL (checked by the service). */
  link: z.string().trim().min(10).max(512),
  firstName: z
    .string({ error: "Type your first name" })
    .trim()
    .transform((v) => v.replace(/\s+/g, " "))
    .pipe(z.string().min(1, "Type your first name").max(FIRST_NAME_MAX, "Too long").regex(FIRST_NAME_PATTERN, "Type your first name")),
  phone: f.phone(),
  consent: f.bool().refine((v) => v === true, { message: "Please agree that we may contact you about today's visit" }),
  /** Hidden honeypot: never a validation error (bots learn nothing); the service drops filled requests. */
  website: z.string().max(500).optional(),
  lang: z.string().max(5).optional(),
});
export type DoorTokenInput = z.output<typeof doorTokenSchema>;
