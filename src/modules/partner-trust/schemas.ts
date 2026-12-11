import { z } from "zod";

import { PARTNER_IDENTIFIER_KINDS, type PartnerIdentifierKind } from "@/db/schema/partner-trust";
import { f } from "@/lib/validation";

import { PARTNER_CONDUCT } from "./conduct";
import { PARTNER_REFERRAL_OUTCOMES, parsePartnerIdentifierLines } from "./rules";
import type { PartnerIdentifiers } from "./types";

/** Form schemas of "Sourcing partner trust" (client-safe). Command Centre and Partner Portal text is English. */

const IDENTIFIER_FIELDS = { phone: "phones", email: "emails", partner_id: "partnerIds" } as const satisfies Record<PartnerIdentifierKind, string>;

/** Field name of each identifier kind on the admin form (for errors raised by the service). */
export function partnerIdentifierField(kind: PartnerIdentifierKind): (typeof IDENTIFIER_FIELDS)[PartnerIdentifierKind] {
  return IDENTIFIER_FIELDS[kind];
}

/**
 * Add or edit a partner's public check entry (Command Centre, partners.manage). The three textareas hold one value
 * per line and come out as canonical values per kind (`identifiers`). A new entry needs the organisation and the
 * partner's agreement; at least one contact is always needed.
 */
export const partnerCheckEntryFormSchema = z
  .object({
    id: f.optionalUuid(),
    organizationId: f.optionalUuid(),
    publicName: f.text({ min: 2, max: 120, label: "Public name" }),
    publicArea: f.optionalText(120),
    phones: f.longText(1000),
    emails: f.longText(1000),
    partnerIds: f.longText(1000),
    consentConfirmed: f.bool(),
  })
  .transform((v, ctx) => {
    if (!v.id && !v.organizationId) ctx.addIssue({ code: "custom", path: ["organizationId"], message: "Choose the partner" });
    if (!v.id && !v.consentConfirmed) ctx.addIssue({ code: "custom", path: ["consentConfirmed"], message: "Confirm that the partner agreed to be listed" });
    const identifiers = {} as PartnerIdentifiers;
    for (const kind of PARTNER_IDENTIFIER_KINDS) {
      const field = IDENTIFIER_FIELDS[kind];
      const parsed = parsePartnerIdentifierLines(kind, v[field]);
      for (const message of parsed.errors) ctx.addIssue({ code: "custom", path: [field], message });
      identifiers[kind] = parsed.values;
    }
    if (PARTNER_IDENTIFIER_KINDS.every((kind) => identifiers[kind].length === 0)) {
      ctx.addIssue({ code: "custom", path: ["phones"], message: "Add at least one phone number, email address or partner ID" });
    }
    return { id: v.id, organizationId: v.organizationId, publicName: v.publicName, publicArea: v.publicArea || null, identifiers };
  });
export type PartnerCheckEntryInput = z.output<typeof partnerCheckEntryFormSchema>;

export const partnerEntryIdSchema = z.object({ id: z.uuid() });
export const setPartnerListedSchema = z.object({ id: z.uuid(), listed: z.boolean() });

/** Electronic acceptance of the code of conduct: the version shown, typed full name and a tick. */
export const acceptConductSchema = z.object({
  version: z.literal(PARTNER_CONDUCT.version, { error: "The code of conduct has changed. Reload the page and read the new version." }),
  acceptedByName: f.text({ min: 2, max: 120, label: "Your full name" }),
  confirm: f.bool().refine((v) => v, "Confirm that you have read the code of conduct and will follow it"),
  /** Where to go after accepting (checked with safeReturnTo by the action). */
  next: f.optionalText(500),
});
export type AcceptConductInput = z.output<typeof acceptConductSchema>;

/** Filters of the referred candidates table (search params). */
export const referralFilterSchema = z.object({
  outcome: z.enum(PARTNER_REFERRAL_OUTCOMES).optional().catch(undefined),
});
