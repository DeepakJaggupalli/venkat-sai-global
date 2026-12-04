/**
 * zod schemas for the family-contacts forms (client-safe). Messages are worker-family catalogue keys: the action
 * wrappers in form-action.ts translate them into the visitor's language (English for staff).
 */
import { z } from "zod";

import { f, normalizePhone } from "@/lib/validation";

import { FAMILY_CHANNEL_VALUES, FAMILY_LANGUAGE_VALUES, FAMILY_RELATION_VALUES } from "./rules";

export const FAMILY_NAME_MAX = 80;
export const FAMILY_REPORT_MESSAGE_MAX = 1000;
const TOKEN_MAX = 512;

/** The 12-character Crockford code of a check-in link (upper-cased: people retype links). */
export const checkinCodeField = z
  .string({ error: "errors.linkInvalid" })
  .trim()
  .toUpperCase()
  .regex(/^[0-9A-Z]{12}$/, "errors.linkInvalid");

const tokenField = z.string({ error: "errors.linkInvalid" }).min(1, "errors.linkInvalid").max(TOKEN_MAX, "errors.linkInvalid");

export const familyContactInputSchema = z.object({
  name: z.string({ error: "errors.name" }).trim().min(1, "errors.name").max(FAMILY_NAME_MAX, "errors.name"),
  relation: z.enum(FAMILY_RELATION_VALUES, { error: "errors.relation" }),
  // Numbers typed without a country code are Indian (most families are in Andhra Pradesh and Telangana).
  phone: z
    .string({ error: "errors.phone" })
    .trim()
    .transform((value, ctx) => {
      const e164 = normalizePhone(value, "IN");
      if (!e164) {
        ctx.addIssue({ code: "custom", message: "errors.phone" });
        return z.NEVER;
      }
      return e164;
    }),
  channel: z.enum(FAMILY_CHANNEL_VALUES, { error: "errors.generic" }).default("whatsapp"),
  language: z.enum(FAMILY_LANGUAGE_VALUES, { error: "errors.generic" }).default("en"),
  consent: f.bool().refine((given) => given, "errors.consent"),
});
export type FamilyContactInput = z.output<typeof familyContactInputSchema>;

/** Language of the check-in page the request came from (the answer is in it; the visitor's cookie when absent). */
const checkinLanguage = z.enum(FAMILY_LANGUAGE_VALUES, { error: "errors.generic" }).optional();

/** The "Your family" section of a check-in page: the check-in code is the permission. */
export const checkinFamilyFormSchema = familyContactInputSchema.extend({ code: checkinCodeField, lang: checkinLanguage });

/** Staff add a contact on the CV page (the consent box confirms the worker agreed). */
export const staffFamilyFormSchema = familyContactInputSchema.extend({ cvSubmissionId: z.uuid("errors.generic") });

export const removeFamilyContactSchema = z.object({ id: z.uuid("errors.notFound") });
export const removeCheckinFamilyContactSchema = removeFamilyContactSchema.extend({ code: checkinCodeField, lang: checkinLanguage });

/** A message in the staff queue. */
export const familyMessageIdSchema = z.object({ id: z.uuid("errors.generic") });

/** Language of the family page the form was sent from (answers and staff calls use it). */
const pageLanguage = z.enum(FAMILY_LANGUAGE_VALUES).catch("en");

/** "We cannot reach them" on the family page. */
export const familyReportSchema = z.object({
  token: tokenField,
  lang: pageLanguage,
  message: z.string().trim().max(FAMILY_REPORT_MESSAGE_MAX, "errors.message").optional(),
});

/** "Stop messages" / "Start messages again" on the family page. */
export const familyMessagesSwitchSchema = z.object({ token: tokenField, lang: pageLanguage, stop: f.bool() });
