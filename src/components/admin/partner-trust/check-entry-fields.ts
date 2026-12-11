import type { AdminFieldSpec } from "@/components/admin/action-form";
import { MAX_PARTNER_IDENTIFIERS_PER_KIND } from "@/modules/partner-trust/rules";
import type { PartnerCheckEntryDetail } from "@/modules/partner-trust/types";

const LINES = `One per line, up to ${MAX_PARTNER_IDENTIFIERS_PER_KIND}.`;

/**
 * Fields of the add / edit form of a partner's public check entry (ActionForm with savePartnerCheckEntryAction), the
 * same layout as the Verify our staff form. The agreement box appears only when adding.
 */
export function checkEntryFields(opts: { entry: PartnerCheckEntryDetail } | { defaultName: string }): AdminFieldSpec[] {
  const entry = "entry" in opts ? opts.entry : null;
  return [
    {
      name: "publicName",
      label: "Public name",
      required: true,
      defaultValue: entry?.publicName ?? ("defaultName" in opts ? opts.defaultName : undefined),
      hint: "Shown on the public page, for example Sri Sai Manpower Consultants.",
    },
    { name: "publicArea", label: "Area", optional: true, defaultValue: entry?.publicArea, hint: "Shown on the public page, for example Srikakulam, Andhra Pradesh." },
    {
      name: "phones",
      label: "Official phone numbers",
      kind: "textarea",
      optional: true,
      rows: 3,
      defaultValue: entry?.identifiers.phone.join("\n"),
      hint: `${LINES} Numbers without a country code are read as Indian. Never add our office numbers or a team member's number.`,
    },
    { name: "emails", label: "Official email addresses", kind: "textarea", optional: true, rows: 2, defaultValue: entry?.identifiers.email.join("\n"), hint: LINES },
    {
      name: "partnerIds",
      label: "Partner ID card numbers",
      kind: "textarea",
      optional: true,
      rows: 2,
      defaultValue: entry?.identifiers.partner_id.join("\n"),
      hint: `${LINES} 4 to 20 letters and digits; spaces and hyphens are ignored. Start partner IDs with VSP so they never look like staff IDs.`,
    },
    ...(entry
      ? []
      : [
          {
            name: "consentConfirmed",
            label: "The partner agreed that the public page may confirm its name, area and these contacts. Field agents' own numbers are added only with their agreement.",
            kind: "checkbox",
          } satisfies AdminFieldSpec,
        ]),
  ];
}
