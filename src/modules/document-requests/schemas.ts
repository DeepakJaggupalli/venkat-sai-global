/**
 * Zod schemas of the document request forms and the list filters (client-safe). Items arrive as JSON (`items:json`)
 * from the item picker; the server re-checks everything.
 */
import { z } from "zod";

import { DOCUMENT_REQUEST_ITEM_KINDS, DOCUMENT_REQUEST_LANGUAGES } from "@/db/schema/document-requests";
import type { SearchParams } from "@/lib/http";
import { f } from "@/lib/validation";

import { BULK_DECISIONS, itemKey, LIST_TABS, MAX_ITEMS_PER_REQUEST, NOTE_MAX, REASON_MAX, REASON_MIN, REVIEW_DECISIONS, TITLE_MAX, type ListTab } from "./rules";

const optionalTitle = z
  .string()
  .trim()
  .max(TITLE_MAX, `Keep the title to ${TITLE_MAX} characters`)
  .nullish()
  .transform((v) => (v ? v : undefined));

export const itemInputSchema = z
  .object({ kind: z.enum(DOCUMENT_REQUEST_ITEM_KINDS, { error: "Choose a document" }), title: optionalTitle })
  .superRefine((v, ctx) => {
    if (v.kind === "other" && !v.title) ctx.addIssue({ code: "custom", path: ["title"], message: "Say which document you need" });
  });
export type ItemInputValue = z.output<typeof itemInputSchema>;

export const itemsSchema = z
  .array(itemInputSchema, { error: "Choose at least one document" })
  .min(1, "Choose at least one document")
  .max(MAX_ITEMS_PER_REQUEST, `Ask for at most ${MAX_ITEMS_PER_REQUEST} documents at a time`)
  .superRefine((items, ctx) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      const key = itemKey(item);
      if (seen.has(key)) ctx.addIssue({ code: "custom", path: [index], message: "This document is in the list twice. Give each one its own title." });
      seen.add(key);
    });
  });

const language = z.enum(DOCUMENT_REQUEST_LANGUAGES, { error: "Choose a language" }).default("en");
const noteToPerson = z.string().trim().max(NOTE_MAX, `Keep the note to ${NOTE_MAX} characters`).optional();

export const SUBJECT_KINDS = ["cv", "candidate"] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];
export type Subject = { kind: SubjectKind; id: string };

export const createRequestSchema = z.object({
  subjectKind: z.enum(SUBJECT_KINDS),
  subjectId: f.uuid(),
  items: itemsSchema,
  language,
  noteToPerson,
  requirementId: f.optionalUuid(),
});
export type CreateRequestInput = z.output<typeof createRequestSchema>;

export const bulkFromRequirementSchema = z.object({
  requirementId: f.uuid(),
  shortlistId: f.optionalUuid(),
  decision: z.enum(BULK_DECISIONS).default("interview"),
  items: itemsSchema,
  language,
  noteToPerson,
});
export type BulkFromRequirementInput = z.output<typeof bulkFromRequirementSchema>;

export const addItemsSchema = z.object({ id: f.uuid(), items: itemsSchema });
export type AddItemsInput = z.output<typeof addItemsSchema>;

export const reviewSchema = z
  .object({
    itemId: f.uuid(),
    decision: z.enum(REVIEW_DECISIONS),
    reason: z.string().trim().max(REASON_MAX, `Keep the reason to ${REASON_MAX} characters`).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.decision === "ask_again" && (!v.reason || v.reason.length < REASON_MIN)) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "Tell the person what to fix. They will see this." });
    }
  })
  .transform((v) => ({ ...v, reason: v.decision === "ask_again" ? v.reason : undefined }));
export type ReviewInput = z.output<typeof reviewSchema>;

export const requestIdSchema = z.object({ id: f.uuid() });

export type ListSearch = { show: ListTab | null; q: string | null; requirementId: string | null; page: number };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The list page filters with safe fallbacks (an unknown tab or a malformed id is ignored, never an error). */
export function parseListSearch(params: SearchParams | undefined): ListSearch {
  const show = z.enum(LIST_TABS).safeParse(first(params?.show));
  const q = z.string().trim().min(1).max(60).safeParse(first(params?.q));
  const requirement = z.uuid().safeParse(first(params?.requirement));
  const page = z.coerce.number().int().min(1).max(1000).safeParse(first(params?.page));
  return {
    show: show.success ? show.data : null,
    q: q.success ? q.data : null,
    requirementId: requirement.success ? requirement.data.toLowerCase() : null,
    page: page.success ? page.data : 1,
  };
}
