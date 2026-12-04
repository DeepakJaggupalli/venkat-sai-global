import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import type { SelectOption } from "@/components/shared/types";
import { linkRequirementInvoiceAction } from "@/modules/requirement-costs/actions";

type CountInvoiceFormProps = {
  /** The requirement the invoice counts for (Profit card), or a picker (report "Count an invoice"). */
  target: { requirementId: string } | { requirementOptions: SelectOption[] };
  /** Invoices that may be counted (built server-side); the service checks the employer rules again. */
  invoiceOptions: SelectOption[];
  /** Which invoices are offered and why. */
  hint: string;
};

/** Count an issued employer invoice towards a requirement's revenue. */
export function CountInvoiceForm({ target, invoiceOptions, hint }: CountInvoiceFormProps) {
  const fields: AdminFieldSpec[] = [
    ...("requirementOptions" in target
      ? [{ name: "requirementId", label: "Requirement", kind: "search-select", options: target.requirementOptions, required: true, placeholder: "Search by code, title or employer" } satisfies AdminFieldSpec]
      : []),
    { name: "invoiceId", label: "Invoice", kind: "search-select", options: invoiceOptions, required: true, placeholder: "Search by invoice number or employer", hint },
  ];
  return (
    <ActionForm
      action={linkRequirementInvoiceAction}
      hidden={{ requirementId: "requirementId" in target ? target.requirementId : undefined }}
      fields={fields}
      submitLabel="Count invoice"
      testId="count-invoice-form"
    />
  );
}
