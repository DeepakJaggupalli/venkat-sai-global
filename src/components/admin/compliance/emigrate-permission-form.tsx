import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { FileUpload } from "@/components/files";
import { saveEmigratePermissionAction } from "@/modules/compliance/actions";
import { EMIGRATE_STATUS_OPTIONS, UPLOAD_HINTS } from "@/modules/compliance/labels";
import type { EmigratePermissionView } from "@/modules/compliance/queries";

/**
 * Add or edit an eMigrate demand / permission of one requirement, exactly as recorded on eMigrate. `paperOptions` are
 * the requirement's demand letters in Employer papers (null hides the picker while employer papers are switched off;
 * a link already made is kept).
 */
export function EmigratePermissionForm({ requirementId, permission, paperOptions }: { requirementId: string; permission?: EmigratePermissionView; paperOptions: { value: string; label: string }[] | null }) {
  const fields: AdminFieldSpec[] = [
    { name: "demandReference", label: "Demand reference", required: true, hint: "As shown on eMigrate.", defaultValue: permission?.demandReference ?? null },
    { name: "permissionNumber", label: "Permission number", optional: true, hint: "Once the permission is given.", defaultValue: permission?.permissionNumber ?? null },
    { name: "status", label: "Status", kind: "select", required: true, options: EMIGRATE_STATUS_OPTIONS, defaultValue: permission?.status ?? "applied" },
    { name: "approvedWorkers", label: "Workers approved", kind: "number", optional: true, min: 1, max: 10000, defaultValue: permission?.approvedWorkers ?? null },
    { name: "appliedOn", label: "Applied on", kind: "date", optional: true, defaultValue: permission?.appliedOn ?? null },
    { name: "approvedOn", label: "Approved on", kind: "date", optional: true, defaultValue: permission?.approvedOn ?? null },
    { name: "validUntil", label: "Valid until", kind: "date", optional: true, hint: "The last day of validity as recorded on the permission.", defaultValue: permission?.validUntil ?? null },
    { name: "notes", label: "Notes", kind: "textarea", optional: true, rows: 3, hint: "Staff only. Never shown to the employer.", defaultValue: permission?.notes ?? null, wide: true },
  ];
  if (paperOptions) {
    fields.splice(7, 0, {
      name: "employerPaperId",
      label: "Demand letter",
      kind: "select",
      optional: true,
      allowClear: true,
      options: paperOptions,
      placeholder: paperOptions.length ? "Choose" : "No demand letter in Employer papers yet",
      hint: "The demand letter kept in Employer papers, if this permission is for it.",
      defaultValue: permission?.employerPaperId ?? null,
    });
  }
  return (
    <ActionForm
      action={saveEmigratePermissionAction}
      hidden={{ id: permission?.id, requirementId, ...(paperOptions ? {} : { employerPaperId: permission?.employerPaperId ?? undefined }) }}
      fields={fields}
      columns={2}
      submitLabel={permission ? "Save" : "Add permission"}
      resetOnSuccess={!permission}
      testId={permission ? `emigrate-permission-form-${permission.id}` : "emigrate-permission-form"}
    >
      <FileUpload purpose="employer_paper" name="fileId" label="Scan of the permission (optional)" description={UPLOAD_HINTS.permission} defaultFiles={permission?.file ? [permission.file] : undefined} />
    </ActionForm>
  );
}
