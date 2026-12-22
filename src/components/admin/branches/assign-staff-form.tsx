import { ActionForm } from "@/components/admin/action-form";
import type { SelectOption } from "@/components/shared/types";
import { assignStaffAction } from "@/modules/branches/actions";

/**
 * "Add a staff member" on a branch page (users.manage). Someone already in another branch moves here: a staff member
 * belongs to one branch at a time.
 */
export function AssignStaffForm({ branchId, staff }: { branchId: string; staff: SelectOption[] }) {
  return (
    <ActionForm
      action={assignStaffAction}
      fields={[
        {
          name: "userId",
          label: "Staff member",
          kind: "search-select",
          required: true,
          options: staff,
          placeholder: "Choose a staff member",
          hint: "Someone in another branch moves to this one. New dates and token queues they open get this branch.",
        },
      ]}
      hidden={{ branchId }}
      submitLabel="Add to this branch"
      resetOnSuccess
      testId="branch-assign-staff"
    />
  );
}
