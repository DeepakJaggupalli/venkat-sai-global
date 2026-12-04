import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { FileUpload } from "@/components/files";
import type { SelectOption } from "@/components/shared/types";
import { formatMinorPlain, minorUnitsFor } from "@/modules/commercial/money";
import { saveRequirementCostAction } from "@/modules/requirement-costs/actions";
import { COST_CATEGORY_OPTIONS } from "@/modules/requirement-costs/labels";
import type { RequirementCostItem } from "@/modules/requirement-costs/types";

type CostFormProps = {
  /** The requirement the cost belongs to (requirement cards), or a picker (report "Add a cost"). */
  target: { requirementId: string } | { requirementOptions: SelectOption[] };
  cost?: RequirementCostItem;
  currencies: SelectOption[];
  defaultCurrency: string;
  /** Calendar day in the platform time zone ('YYYY-MM-DD'). */
  today: string;
};

/** Add or edit one cost of a requirement, with an optional receipt (private, staff-only file). */
export function CostForm({ target, cost, currencies, defaultCurrency, today }: CostFormProps) {
  const fields: AdminFieldSpec[] = [
    ...("requirementOptions" in target
      ? [{ name: "requirementId", label: "Requirement", kind: "search-select", options: target.requirementOptions, required: true, placeholder: "Search by code, title or employer", wide: true } satisfies AdminFieldSpec]
      : []),
    { name: "spentOn", label: "Date paid", kind: "date", required: true, defaultValue: cost?.spentOn ?? today },
    { name: "category", label: "What for", kind: "select", options: COST_CATEGORY_OPTIONS, required: true, placeholder: "Choose", defaultValue: cost?.category ?? null },
    { name: "amount", label: "Amount", kind: "number", required: true, min: 0, step: "any", defaultValue: cost ? formatMinorPlain(cost.amountMinor, minorUnitsFor(cost.currency)) : null },
    { name: "currency", label: "Currency", kind: "search-select", options: currencies, required: true, defaultValue: cost?.currency ?? defaultCurrency },
    { name: "paidTo", label: "Paid to", required: true, placeholder: "Facebook ads, Apollo Clinic, IndiGo", defaultValue: cost?.paidTo ?? null, wide: true },
    { name: "note", label: "Note", kind: "textarea", optional: true, rows: 2, hint: "Staff only.", defaultValue: cost?.note ?? null },
  ];
  return (
    <ActionForm
      action={saveRequirementCostAction}
      hidden={{ id: cost?.id, requirementId: "requirementId" in target ? target.requirementId : undefined }}
      fields={fields}
      columns={2}
      submitLabel="Save cost"
      testId={cost ? `cost-form-${cost.id}` : "cost-form"}
    >
      <FileUpload purpose="cost_receipt" name="receiptFileId" label="Receipt" description="Photo or PDF of the bill, up to 10 MB." defaultFiles={cost?.receipt ? [cost.receipt] : undefined} />
    </ActionForm>
  );
}
