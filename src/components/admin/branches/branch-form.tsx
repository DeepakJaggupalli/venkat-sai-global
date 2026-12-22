import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { BRANCH_ADDRESS_MAX, BRANCH_NAME_MAX, BRANCH_NOTES_MAX, BRANCH_SORT_MAX, type BranchRow } from "@/db/schema/branches";
import { saveBranchAction } from "@/modules/branches/actions";
import { branchAdminPath } from "@/modules/branches/labels";
import { formatOfficePhone } from "@/modules/branches/rules";

/**
 * New or edit form of a branch (Server Action saveBranchAction). Everything here except the notes may be shown on the
 * contact page, so it holds office details only: never a staff member's personal number.
 */
export function BranchForm({ branch }: { branch?: BranchRow }) {
  const fields: AdminFieldSpec[] = [
    { name: "name", label: "Name", required: true, defaultValue: branch?.name ?? null, hint: `As shown on the contact page and in lists. Up to ${BRANCH_NAME_MAX} characters.` },
    { name: "code", label: "Short code", required: true, defaultValue: branch?.code ?? null, hint: "2 to 8 capital letters or digits, shown in lists and filters." },
    { name: "city", label: "City or town", optional: true, defaultValue: branch?.city ?? null },
    {
      name: "address",
      label: "Full address",
      kind: "textarea",
      required: true,
      rows: 3,
      wide: true,
      defaultValue: branch?.address ?? null,
      hint: `The postal address people come to. It can also be used as the venue of a date or token queue. Up to ${BRANCH_ADDRESS_MAX} characters.`,
    },
    { name: "phone", label: "Office phone", kind: "tel", optional: true, defaultValue: branch?.phoneE164 ? formatOfficePhone(branch.phoneE164) : null, hint: "With country code. Leave blank to show only the main numbers." },
    { name: "whatsapp", label: "Office WhatsApp", kind: "tel", optional: true, defaultValue: branch?.whatsappE164 ? formatOfficePhone(branch.whatsappE164) : null, hint: "With country code." },
    { name: "email", label: "Office email", kind: "email", optional: true, defaultValue: branch?.email ?? null },
    { name: "mapUrl", label: "Google Maps link", optional: true, defaultValue: branch?.mapUrl ?? null, hint: "The share link of the office on Google Maps, starting with https://." },
    { name: "sortOrder", label: "Order in lists", kind: "number", optional: true, min: 0, max: BRANCH_SORT_MAX, defaultValue: branch?.sortOrder ?? 0, hint: "Smaller numbers come first. The main office is always first." },
    {
      name: "showOnContact",
      label: "Show on the contact page",
      kind: "checkbox",
      defaultValue: branch?.showOnContact ?? true,
      hint: "Listed with its address, phone, WhatsApp and map while it is active and the contact page list is switched on.",
    },
    { name: "notes", label: "Staff notes", kind: "textarea", optional: true, rows: 2, wide: true, defaultValue: branch?.notes ?? null, hint: `Staff only, never on the website. Up to ${BRANCH_NOTES_MAX} characters.` },
  ];

  return (
    <ActionForm
      action={saveBranchAction}
      fields={fields}
      hidden={{ id: branch?.id }}
      columns={2}
      submitLabel={branch ? "Save branch" : "Add branch"}
      successHref={branch ? undefined : branchAdminPath("{id}")}
      testId="branch-form"
    />
  );
}
