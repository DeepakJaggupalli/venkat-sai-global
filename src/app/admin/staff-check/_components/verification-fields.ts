import type { AdminFieldSpec } from "@/components/admin/action-form";
import type { SelectOption } from "@/components/shared/types";
import { MAX_IDENTIFIERS_PER_KIND } from "@/modules/staff-check/rules";
import type { StaffVerificationDetail } from "@/modules/staff-check/types";

const LINES = `One per line, up to ${MAX_IDENTIFIERS_PER_KIND}.`;

/**
 * Fields of the add / edit form (ActionForm with saveStaffVerificationAction). The staff account and the consent box
 * appear only when adding; editing keeps the account.
 */
export function verificationFields(opts: { staff: SelectOption[] } | { entry: StaffVerificationDetail }): AdminFieldSpec[] {
  const entry = "entry" in opts ? opts.entry : null;
  return [
    ...(entry
      ? []
      : [
          {
            name: "userId",
            label: "Team member",
            kind: "search-select",
            required: true,
            options: "staff" in opts ? opts.staff : [],
            placeholder: "Choose a staff account",
            hint: "Only active staff accounts can be listed. People who leave or are suspended stop being confirmed at once.",
          } satisfies AdminFieldSpec,
        ]),
    { name: "publicName", label: "Public name", required: true, defaultValue: entry?.publicName, hint: "Shown on the public page, for example K. Ravi Kumar." },
    { name: "publicRole", label: "Role", required: true, defaultValue: entry?.publicRole, hint: "Shown on the public page, for example Recruitment coordinator." },
    {
      name: "phones",
      label: "Official phone numbers",
      kind: "textarea",
      optional: true,
      rows: 3,
      defaultValue: entry?.identifiers.phone.join("\n"),
      hint: `${LINES} Numbers without a country code are read as Indian. Do not add office numbers: they are confirmed for everyone.`,
    },
    { name: "emails", label: "Official email addresses", kind: "textarea", optional: true, rows: 2, defaultValue: entry?.identifiers.email.join("\n"), hint: LINES },
    {
      name: "staffIds",
      label: "Staff ID card numbers",
      kind: "textarea",
      optional: true,
      rows: 2,
      defaultValue: entry?.identifiers.staff_id.join("\n"),
      hint: `${LINES} 4 to 20 letters and digits; spaces and hyphens are ignored. Use numbers that are hard to guess.`,
    },
    ...(entry
      ? []
      : [
          {
            name: "consentConfirmed",
            label: "This person agreed that the public page may confirm their name, role and these contacts.",
            kind: "checkbox",
          } satisfies AdminFieldSpec,
        ]),
  ];
}
