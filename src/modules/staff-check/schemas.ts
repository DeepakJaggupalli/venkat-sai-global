import { z } from "zod";

import { STAFF_IDENTIFIER_KINDS, type StaffIdentifierKind } from "@/db/schema/staff-verifications";
import { DEFAULT_LOCALE, LOCALES } from "@/i18n/config";
import { f } from "@/lib/validation";

import { FRAUD_REPORT_KINDS, parseIdentifierLines, STAFF_CHECK_QUERY_MAX } from "./rules";

/**
 * Form schemas of "Verify our staff" (client-safe). Error texts are English: the public page maps field names and
 * codes to its own translations; the Command Centre shows them as they are.
 */

export const staffCheckQuerySchema = z.object({
  query: z
    .string({ error: "Enter a phone number, email address or staff ID card number" })
    .trim()
    .min(1, "Enter a phone number, email address or staff ID card number")
    .max(STAFF_CHECK_QUERY_MAX, "This is too long"),
});
export type StaffCheckQueryInput = z.output<typeof staffCheckQuerySchema>;

export const fraudReportSchema = z
  .object({
    kind: f.enumOf(FRAUD_REPORT_KINDS, "Choose what happened"),
    paidMoney: f.enumOf(["yes", "no"], "Tell us whether you already paid money"),
    suspect: f.optionalText(300),
    /** A sourcing partner that submitted the signed-in reporter (ops.partner_trust; checked again by the service). */
    partnerOrganizationId: f.optionalUuid(),
    details: f.text({ min: 10, max: 5000, label: "Details" }),
    name: f.optionalText(120),
    phone: f.optionalPhone(),
    email: f.optionalEmail(),
    consentToContact: f.bool(),
    /** Honeypot (hidden field). */
    website: z.string().optional(),
    locale: z.enum(LOCALES).catch(DEFAULT_LOCALE),
  })
  .superRefine((v, ctx) => {
    if ((v.phone || v.email) && !v.consentToContact) {
      ctx.addIssue({ code: "custom", path: ["consentToContact"], message: "Agree that we may contact you, or leave your phone and email empty" });
    }
  });
export type FraudReportInput = z.output<typeof fraudReportSchema>;

const IDENTIFIER_FIELDS = { phone: "phones", email: "emails", staff_id: "staffIds" } as const satisfies Record<StaffIdentifierKind, string>;

/**
 * Add or edit a listed team member (Command Centre). The three textareas hold one value per line; they come out as
 * canonical values per kind (`identifiers`). New entries need the staff account and the team member's agreement.
 */
export const staffVerificationFormSchema = z
  .object({
    id: f.optionalUuid(),
    userId: f.optionalUuid(),
    publicName: f.text({ min: 2, max: 80, label: "Public name" }),
    publicRole: f.text({ min: 2, max: 80, label: "Role" }),
    phones: f.longText(1000),
    emails: f.longText(1000),
    staffIds: f.longText(1000),
    consentConfirmed: f.bool(),
  })
  .transform((v, ctx) => {
    if (!v.id && !v.userId) ctx.addIssue({ code: "custom", path: ["userId"], message: "Choose the team member" });
    if (!v.id && !v.consentConfirmed) ctx.addIssue({ code: "custom", path: ["consentConfirmed"], message: "Confirm that this person agreed to be listed" });
    const identifiers = {} as Record<StaffIdentifierKind, string[]>;
    for (const kind of STAFF_IDENTIFIER_KINDS) {
      const field = IDENTIFIER_FIELDS[kind];
      const parsed = parseIdentifierLines(kind, v[field]);
      for (const message of parsed.errors) ctx.addIssue({ code: "custom", path: [field], message });
      identifiers[kind] = parsed.values;
    }
    if (STAFF_IDENTIFIER_KINDS.every((kind) => identifiers[kind].length === 0)) {
      ctx.addIssue({ code: "custom", path: ["phones"], message: "Add at least one phone number, email address or staff ID" });
    }
    return { id: v.id, userId: v.userId, publicName: v.publicName, publicRole: v.publicRole, identifiers };
  });
export type StaffVerificationFormInput = z.output<typeof staffVerificationFormSchema>;

/** Field name of each identifier kind on the admin form (for errors raised by the service). */
export function identifierField(kind: StaffIdentifierKind): (typeof IDENTIFIER_FIELDS)[StaffIdentifierKind] {
  return IDENTIFIER_FIELDS[kind];
}

export const staffVerificationIdSchema = z.object({ id: z.uuid() });
export const setListedSchema = z.object({ id: z.uuid(), listed: z.boolean() });
