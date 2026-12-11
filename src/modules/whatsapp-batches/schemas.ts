/**
 * WhatsApp templates and send to many: zod schemas for the staff forms, actions and search params (client-safe).
 * Messages are English (Command Centre). Blank form inputs arrive as undefined (formDataToObject).
 */
import { z } from "zod";

import type { WhatsappBatchValues } from "@/db/schema/whatsapp-messages";
import type { SearchParams } from "@/lib/http";
import { f } from "@/lib/validation";
import { CV_SUBMISSION_FILTER_KEYS, cvSubmissionFiltersSchema } from "@/modules/operations/cv-submission-schemas";

import {
  BODY_MAX,
  BUILT_IN_KEYS,
  HARD_MAX_RECIPIENTS,
  hasUnbalancedBraces,
  LANGUAGE_VALUES,
  LINK_MAX,
  LIST_TABS,
  NOTE_MAX,
  OPT_OUT_REASON_VALUES,
  OPT_OUT_SCOPE_VALUES,
  parseFromKey,
  parsePersonKey,
  parseTemplateRef,
  PURPOSE_VALUES,
  QUEUE_SHOWS,
  SKIP_REASON_VALUES,
  TEMPLATE_TITLE_MAX,
  TITLE_MAX,
  unknownPlaceholders,
  VALUE_MAX,
  type CvFilterParams,
  type TemplateRef,
  type WhatsappFrom,
} from "./rules";

/** A browser counts a textarea line break as one character but sends CRLF: unify before lengths are checked. */
const unifyLineBreaks = (value: unknown) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n") : value);

// ---------------------------------------------------------------------------
// Where a batch comes from
// ---------------------------------------------------------------------------

/** Applicants list filters: only the list's own keys, each checked by the list's schema (an invalid value is dropped). */
export function cleanCvFilters(raw: Record<string, unknown>): CvFilterParams {
  const text = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  const parsed = cvSubmissionFiltersSchema.parse(Object.fromEntries(CV_SUBMISSION_FILTER_KEYS.map((k) => [k, text(raw[k]) || undefined])));
  const out: CvFilterParams = {};
  for (const key of CV_SUBMISSION_FILTER_KEYS) {
    const value = parsed[key];
    if (value === undefined || value === "") continue;
    out[key] = value === true ? "1" : String(value);
  }
  return out;
}

const uuid = f.uuid();

export const whatsappFromSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("requirement"), id: uuid }),
  z.object({ kind: z.literal("poster"), id: uuid }),
  z.object({ kind: z.literal("cv"), id: uuid }),
  z.object({ kind: z.literal("shortlist"), id: uuid, decision: z.literal("interview").optional() }),
  z.object({ kind: z.literal("slot"), id: uuid, all: z.boolean().optional() }),
  z.object({ kind: z.literal("batch"), id: uuid, all: z.boolean().optional() }),
  z.object({
    kind: z.literal("returning"),
    country: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, "Choose a country")
      .optional(),
  }),
  z.object({
    kind: z.literal("cv_filter"),
    // Never "everyone": at least one Applicants filter must be set.
    filters: z
      .record(z.string(), z.unknown())
      .transform(cleanCvFilters)
      .refine((filters) => Object.keys(filters).length > 0, "Set at least one Applicants filter first"),
  }),
]) satisfies z.ZodType<WhatsappFrom>;

/** ?from=… on /admin/whatsapp/new (see newBatchHref); null when the link is not one we make. */
export function fromSearchParams(sp: SearchParams): WhatsappFrom | null {
  const first = (key: string) => {
    const v = sp[key];
    return Array.isArray(v) ? v[0] : v;
  };
  const key = parseFromKey(first("from"));
  if (!key) return null;
  let candidate: Record<string, unknown>;
  switch (key.kind) {
    case "returning":
      candidate = { kind: key.kind, country: first("country") || undefined };
      break;
    case "cv_filter":
      candidate = { kind: key.kind, filters: Object.fromEntries(CV_SUBMISSION_FILTER_KEYS.map((k) => [k, first(k)])) };
      break;
    case "shortlist":
      candidate = { kind: key.kind, id: key.id, decision: first("decision") === "interview" ? "interview" : undefined };
      break;
    case "slot":
    case "batch":
      candidate = { kind: key.kind, id: key.id, all: first("all") === "1" ? true : undefined };
      break;
    default:
      candidate = { kind: key.kind, id: key.id };
  }
  const parsed = whatsappFromSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

// ---------------------------------------------------------------------------
// Creating a batch
// ---------------------------------------------------------------------------

const templateRefField = z
  .string({ error: "Choose a template" })
  .trim()
  .refine((ref) => parseTemplateRef(ref) !== null, "Choose a template")
  .transform((ref) => ref as TemplateRef);

const valueField = (max: number) => z.preprocess(unifyLineBreaks, z.string().trim().max(max, `At most ${max} characters`).optional());

const peopleField = f
  .stringArray()
  .pipe(
    z
      .array(z.string().refine((key) => parsePersonKey(key) !== null, "This person could not be found"))
      .min(1, "Tick at least one person")
      .max(HARD_MAX_RECIPIENTS, `At most ${HARD_MAX_RECIPIENTS} people in one batch`),
  )
  .transform((keys) => keys.map((k) => k.toLowerCase()))
  .refine((keys) => new Set(keys).size === keys.length, "The same person is ticked twice");

/**
 * The new-batch form. `from` comes as JSON (from:json); people are "cv:<id>", "profile:<id>" or "booking:<id>" keys,
 * in the order shown. Shared values are optional here: the service requires the ones the template uses. The link
 * must be a web address; the service only accepts one on our own website (APP_URL, https in production), so a
 * development server on http://localhost still works.
 */
export const createBatchSchema = z
  .object({
    from: whatsappFromSchema,
    people: peopleField,
    template: templateRefField,
    language: f.enumOf(LANGUAGE_VALUES, "Choose the message language"),
    title: f.text({ max: TITLE_MAX, label: "Title" }),
    job: valueField(VALUE_MAX),
    country: valueField(VALUE_MAX),
    date: valueField(VALUE_MAX),
    time: valueField(VALUE_MAX),
    venue: valueField(VALUE_MAX),
    note: valueField(NOTE_MAX),
    link: z
      .string()
      .trim()
      .max(LINK_MAX, `At most ${LINK_MAX} characters`)
      .pipe(z.url({ protocol: /^https?$/, error: "Enter the address of a page on our own website" }))
      .optional(),
  })
  .transform(({ job, country, date, time, venue, note, link, ...rest }) => {
    const sharedValues: WhatsappBatchValues = {};
    for (const [key, value] of Object.entries({ job, country, date, time, venue, link, note })) {
      if (value) sharedValues[key as keyof WhatsappBatchValues] = value;
    }
    return { ...rest, sharedValues };
  });
export type CreateBatchInput = z.output<typeof createBatchSchema>;

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

/** Why a template text cannot be saved, or null. */
export function bodyProblem(body: string): string | null {
  if (body.length > BODY_MAX) return `At most ${BODY_MAX} characters`;
  if (hasUnbalancedBraces(body)) return "Every { needs its } on the same line";
  const unknown = unknownPlaceholders(body);
  if (unknown.length) return `Unknown placeholder ${unknown.map((n) => `{${n}}`).join(", ")}. Use only the placeholders listed.`;
  return null;
}

const optionalBody = z.preprocess(unifyLineBreaks, z.string().trim().optional());

type Bodies = { bodyEn?: string | null; bodyHi?: string | null; bodyTe?: string | null };

function checkBodies(value: Bodies, ctx: z.RefinementCtx): void {
  for (const key of ["bodyEn", "bodyHi", "bodyTe"] as const) {
    const body = value[key];
    const problem = body ? bodyProblem(body) : null;
    if (problem) ctx.addIssue({ code: "custom", path: [key], message: problem });
  }
}

/** One of our own templates (new when id is missing). English is required; a blank Hindi or Telugu text = not offered. */
export const ownTemplateSchema = z
  .object({
    id: f.optionalUuid(),
    title: f.text({ max: TEMPLATE_TITLE_MAX, label: "Title" }),
    purpose: f.enumOf(PURPOSE_VALUES, "Choose what the template is for"),
    bodyEn: z.preprocess(unifyLineBreaks, z.string({ error: "Write the English text" }).trim().min(1, "Write the English text")),
    bodyHi: optionalBody,
    bodyTe: optionalBody,
  })
  .superRefine(checkBodies)
  .transform((v) => ({ ...v, bodyHi: v.bodyHi || null, bodyTe: v.bodyTe || null }));
export type OwnTemplateInput = z.output<typeof ownTemplateSchema>;

/** The office's wording of a standard template: a blank language = the standard wording of that language. */
export const standardTemplateSchema = z
  .object({
    key: f.enumOf(BUILT_IN_KEYS, "Choose a standard template"),
    bodyEn: optionalBody,
    bodyHi: optionalBody,
    bodyTe: optionalBody,
  })
  .superRefine(checkBodies)
  .transform((v) => ({ key: v.key, bodyEn: v.bodyEn || null, bodyHi: v.bodyHi || null, bodyTe: v.bodyTe || null }));
export type StandardTemplateInput = z.output<typeof standardTemplateSchema>;

export const templateActiveSchema = z.object({ ref: templateRefField, active: z.boolean() });
export type TemplateActiveInput = z.output<typeof templateActiveSchema>;

/** The [ref] segment of /admin/whatsapp/templates/[ref]: a standard key or the id of one of ours. */
export const templateRouteSchema = z.union([z.enum(BUILT_IN_KEYS), z.uuid()]);

// ---------------------------------------------------------------------------
// The queue
// ---------------------------------------------------------------------------

export const batchIdSchema = z.object({ batchId: f.uuid() });
export const recipientRefSchema = z.object({ batchId: f.uuid(), recipientId: f.uuid() });

/** Sent, or skipped with a reason. A STOP skip may choose the opt-out scope (default: see defaultStopScope). */
export const markRecipientSchema = z
  .object({
    batchId: f.uuid(),
    recipientId: f.uuid(),
    status: z.enum(["sent", "skipped"]),
    skipReason: z.enum(SKIP_REASON_VALUES).optional(),
    optOutScope: z.enum(OPT_OUT_SCOPE_VALUES).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.status === "skipped" && !v.skipReason) ctx.addIssue({ code: "custom", path: ["skipReason"], message: "Choose why you skipped this person" });
    if (v.status === "sent" && v.skipReason) ctx.addIssue({ code: "custom", path: ["skipReason"], message: "Only a skip has a reason" });
    if (v.optOutScope && v.skipReason !== "opted_out") ctx.addIssue({ code: "custom", path: ["optOutScope"], message: "Only a STOP reply records an opt-out scope" });
  });
export type MarkRecipientInput = z.output<typeof markRecipientSchema>;

// ---------------------------------------------------------------------------
// Opt-outs
// ---------------------------------------------------------------------------

/** A wrong number is blocked for everything, whatever scope was chosen. */
function wrongNumberBlocksAll<T extends { scope: (typeof OPT_OUT_SCOPE_VALUES)[number]; reason: (typeof OPT_OUT_REASON_VALUES)[number] }>(v: T): T {
  return v.reason === "wrong_number" ? { ...v, scope: "all" } : v;
}

const optOutChoice = {
  scope: f.enumOf(OPT_OUT_SCOPE_VALUES, "Choose which messages to stop"),
  reason: f.enumOf(OPT_OUT_REASON_VALUES, "Choose why"),
};

export const optOutPhoneSchema = z.object({ phone: f.phone(), ...optOutChoice }).transform(wrongNumberBlocksAll);
export type OptOutPhoneInput = z.output<typeof optOutPhoneSchema>;

export const optOutCvSchema = z.object({ cvSubmissionId: f.uuid(), ...optOutChoice }).transform(wrongNumberBlocksAll);
export type OptOutCvInput = z.output<typeof optOutCvSchema>;

export const removeOptOutSchema = z.object({ id: f.uuid() });

// ---------------------------------------------------------------------------
// Search params
// ---------------------------------------------------------------------------

/** ?tab=&q=&page= on /admin/whatsapp: anything invalid falls back (open tab, no search, page 1). */
export const batchListFiltersSchema = z.object({
  tab: z.enum(LIST_TABS).catch("open"),
  q: z.string().trim().max(80).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type BatchListFilters = z.output<typeof batchListFiltersSchema>;

/** ?show= on the queue page. */
export const queueShowSchema = z.enum(QUEUE_SHOWS).catch("to_send");
