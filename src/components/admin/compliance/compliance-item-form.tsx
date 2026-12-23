import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { FileUpload } from "@/components/files";
import type { SelectOption } from "@/components/shared/types";
import { formatMinorPlain, minorUnitsFor } from "@/modules/commercial/money";
import { markComplianceItemDoneAction, saveComplianceItemAction } from "@/modules/compliance/actions";
import { COMPLIANCE_KIND_OPTIONS, COMPLIANCE_REPEAT_OPTIONS, OWNER_DATES_RULE, UPLOAD_HINTS } from "@/modules/compliance/labels";
import type { ComplianceItemView } from "@/modules/compliance/queries";

/** What the add and edit forms need from the page. */
export type ComplianceFormData = {
  /** Active staff who can open the compliance calendar. */
  owners: SelectOption[];
  currencies: SelectOption[];
  /** compliance.remind_days, said in the hint. */
  remindDays: number;
  today: string;
};

/** Add or edit a company compliance date (prefilled when editing). */
export function ComplianceItemForm({ item, data }: { item?: ComplianceItemView; data: ComplianceFormData }) {
  const amount = item?.amountMinor != null && item.currency ? formatMinorPlain(item.amountMinor, minorUnitsFor(item.currency)) : null;
  const fields: AdminFieldSpec[] = [
    { name: "kind", label: "What for", kind: "select", required: true, options: COMPLIANCE_KIND_OPTIONS, placeholder: "Choose", defaultValue: item?.kind ?? null },
    { name: "title", label: "Title", required: true, placeholder: "Trade licence 2027", defaultValue: item?.title ?? null },
    { name: "dueOn", label: "Date", kind: "date", required: true, hint: "The deadline or expiry date printed on your certificate, notice or policy.", defaultValue: item?.dueOn ?? null },
    { name: "repeat", label: "Repeats", kind: "select", required: true, options: COMPLIANCE_REPEAT_OPTIONS, defaultValue: item?.repeat ?? "none", hint: "When marked done, a repeating date makes the next one. Check its date then." },
    {
      name: "remindDaysBefore",
      label: "Remind this many days before",
      kind: "number",
      optional: true,
      min: 0,
      max: 365,
      hint: `Leave empty to use the setting (${data.remindDays} days).`,
      defaultValue: item?.remindDaysBefore ?? null,
    },
    { name: "ownerUserId", label: "Person in charge", kind: "search-select", optional: true, allowClear: true, options: data.owners, hint: "Gets the reminders too.", defaultValue: item?.ownerUserId ?? null },
    { name: "reference", label: "Reference number", optional: true, hint: "Certificate, registration, policy, return or guarantee number as printed.", defaultValue: item?.reference ?? null },
    { name: "authority", label: "Issued by", optional: true, hint: "The office, insurer or bank, as printed.", defaultValue: item?.authority ?? null },
    { name: "amount", label: "Amount", kind: "number", optional: true, min: 0, step: "any", hint: "Only where one applies, such as a bank guarantee or a fee.", defaultValue: amount },
    { name: "currency", label: "Currency of the amount", kind: "search-select", optional: true, allowClear: true, options: data.currencies, defaultValue: item?.currency ?? null },
    { name: "officialUrl", label: "Official page", optional: true, placeholder: "https://", hint: "The official website for this date, starting with https://", defaultValue: item?.officialUrl ?? null, wide: true },
    { name: "notes", label: "Notes", kind: "textarea", optional: true, rows: 3, hint: "Staff only. Not sent in reminders.", defaultValue: item?.notes ?? null, wide: true },
  ];
  return (
    <ActionForm
      action={saveComplianceItemAction}
      hidden={{ id: item?.id }}
      fields={fields}
      columns={2}
      submitLabel={item ? "Save" : "Add date"}
      resetOnSuccess={!item}
      intro={<p className="text-sm text-muted-foreground">{OWNER_DATES_RULE}</p>}
      testId={item ? `compliance-item-form-${item.id}` : "compliance-item-form"}
    >
      <FileUpload purpose="compliance_document" name="fileId" label="Proof or certificate (optional)" description={UPLOAD_HINTS.compliance} defaultFiles={item?.file ? [item.file] : undefined} />
    </ActionForm>
  );
}

/** Mark an open date done on a day (today by default). */
export function ComplianceDoneForm({ item, today }: { item: ComplianceItemView; today: string }) {
  return (
    <ActionForm
      action={markComplianceItemDoneAction}
      hidden={{ id: item.id }}
      fields={[{ name: "doneOn", label: "Done on", kind: "date", required: true, defaultValue: today }]}
      submitLabel="Mark done"
      intro={
        <p className="text-sm text-muted-foreground">
          {item.repeat === "none" ? "This date moves to Done." : "This date moves to Done and the next one is added to Upcoming with the same details (no file or notes)."} You can add the proof
          by editing it.
        </p>
      }
      testId={`compliance-done-form-${item.id}`}
    />
  );
}
