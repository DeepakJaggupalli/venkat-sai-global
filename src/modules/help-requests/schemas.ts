/**
 * zod schemas for the help-request forms and staff actions (no server imports). Phone numbers arrive as typed by the
 * worker; the service parses them with the worker's country as the default region (rules.parseWorkerPhone).
 */
import { z } from "zod";

import { HELP_REQUEST_OUTCOMES, HELP_REQUEST_STATUSES, HELP_REQUEST_WORKER_KINDS } from "@/db/schema/help-requests";
import { LOCALES } from "@/i18n/config";
import { f } from "@/lib/validation";

const typedPhone = z.string().trim().max(24, "Enter a shorter phone number").optional();

/** The worker's form (check-in link and People Portal). Workers choose only the worker kinds. */
export const helpRequestFormSchema = z.object({
  kind: f.enumOf(HELP_REQUEST_WORKER_KINDS, "Choose what the problem is"),
  message: f.optionalText(1000),
  contactPhone: typedPhone,
  whatsappPhone: typedPhone,
  countryCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Choose a country").optional(),
});
export type HelpRequestFormInput = z.output<typeof helpRequestFormSchema>;

/** The check-in link form adds the private check-in code and the page language. */
export const checkinHelpSchema = helpRequestFormSchema.extend({
  code: z.string().trim().toUpperCase().regex(/^[0-9A-Z]{12}$/, "This link does not work"),
  locale: z.enum(LOCALES).optional(),
});
export type CheckinHelpInput = z.output<typeof checkinHelpSchema>;

export const helpRequestIdSchema = z.object({ id: z.uuid() });

export const assignHelpSchema = z.object({ id: z.uuid(), assigneeUserId: z.uuid().nullable() });

export const helpNoteSchema = z.object({ id: f.uuid(), note: f.text({ max: 1000, label: "Note" }) });

export const resolveHelpSchema = z.object({
  id: f.uuid(),
  outcome: f.enumOf(HELP_REQUEST_OUTCOMES, "Choose what happened"),
  note: f.text({ max: 1000, label: "What you did" }),
});

/** ?status= on /admin/help-requests (anything else falls back to the default tab). */
export const helpStatusParamSchema = z.enum(HELP_REQUEST_STATUSES);
