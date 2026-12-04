/**
 * Employer paper forms (client-safe zod). Dates stay YYYY-MM-DD strings (date columns in string mode). Empty inputs
 * arrive as undefined (formDataToObject), so an update with an empty field clears it. Length limits mirror the CHECK
 * constraints on employer_papers, which stay the safety net.
 */
import { z } from "zod";

import { f, isCalendarDay } from "@/lib/validation";

import { ATTESTATION_VALUES, EMPLOYER_PAPER_KIND_VALUES, PAPER_LIMITS } from "./constants";

const isoDay = () => z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date").refine(isCalendarDay, "Enter a valid date").optional();

const paperFields = {
  kind: f.enumOf(EMPLOYER_PAPER_KIND_VALUES, "Choose the type of paper"),
  title: z.string().trim().max(PAPER_LIMITS.title, `Use up to ${PAPER_LIMITS.title} characters`).optional(),
  referenceNumber: z.string().trim().max(PAPER_LIMITS.referenceNumber, `Use up to ${PAPER_LIMITS.referenceNumber} characters`).optional(),
  issuedOn: isoDay(),
  expiresOn: isoDay(),
  attestationStatus: f.enumOf(ATTESTATION_VALUES, "Choose the attestation"),
  attestedOn: isoDay(),
  notes: z.string().trim().max(PAPER_LIMITS.notes, `Use up to ${PAPER_LIMITS.notes} characters`).optional(),
};

type PaperFields = { kind: string; title?: string; issuedOn?: string; expiresOn?: string; attestationStatus: string; attestedOn?: string };

/** Cross-field rules shared by add and edit (the same as the CHECK constraints). */
function paperRules(v: PaperFields, ctx: z.RefinementCtx): void {
  if (v.kind === "other" && !v.title) ctx.addIssue({ code: "custom", path: ["title"], message: "Write a name for this paper" });
  if (v.issuedOn && v.expiresOn && v.expiresOn < v.issuedOn) ctx.addIssue({ code: "custom", path: ["expiresOn"], message: "The expiry date cannot be before the issue date" });
  if (v.attestedOn && v.attestationStatus !== "attested") ctx.addIssue({ code: "custom", path: ["attestedOn"], message: "Choose Attested, or clear this date" });
  else if (v.attestedOn && v.issuedOn && v.attestedOn < v.issuedOn) ctx.addIssue({ code: "custom", path: ["attestedOn"], message: "The attestation date cannot be before the issue date" });
}

const UPLOAD_MESSAGE = "Upload the paper: a PDF or photo, up to 4 MB";

export const employerPaperCreateSchema = z
  .object({ requirementId: f.uuid(), fileId: z.uuid({ error: UPLOAD_MESSAGE }), ...paperFields })
  .superRefine(paperRules);

/** Edit: the same fields, plus an optional new file that replaces the current one. */
export const employerPaperUpdateSchema = z
  .object({ id: f.uuid(), fileId: z.uuid({ error: "Upload the new file again" }).optional(), ...paperFields })
  .superRefine(paperRules);

export const employerPaperDeleteSchema = z.object({ id: f.uuid() });

export type EmployerPaperCreateInput = z.infer<typeof employerPaperCreateSchema>;
export type EmployerPaperUpdateInput = z.infer<typeof employerPaperUpdateSchema>;
