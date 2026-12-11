import { LinkTabs } from "@/components/shared/link-tabs";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * Sections of a batch in the Command Centre (switch training.batch_attendance; nothing renders while it is off).
 * The trade test and add-learner tabs are for Venkat Sai batches; institutions run their own batches.
 */
export async function BatchTabs({ staff, batchId, venkatSai }: { staff: StaffContext; batchId: string; venkatSai: boolean }) {
  if (!(await featureOn("training.batch_attendance"))) return null;
  const base = `/admin/training/batches/${batchId}`;
  const items = [
    { href: base, label: "Overview", match: "exact" as const },
    { href: `${base}/attendance`, label: "Attendance", match: "prefix" as const },
    ...(venkatSai && staffCan(staff, ["training.view", "training.manage", "recruitment.assessments"], "any") ? [{ href: `${base}/trade-test`, label: "Trade test", match: "prefix" as const }] : []),
    ...(venkatSai && staffCan(staff, "training.manage") ? [{ href: `${base}/learners`, label: "Add learners", match: "prefix" as const }] : []),
  ];
  return <LinkTabs label="Batch sections" items={items} />;
}
