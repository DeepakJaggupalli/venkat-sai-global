import { GitCompareArrows } from "lucide-react";
import Link from "next/link";

import { profileFlagHref } from "@/modules/duplicates/rules";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { isFeatureEnabled } from "@/modules/settings";

/**
 * "Compare side by side" under a People Portal duplicate flag on the candidate's page (candidates.manage,
 * ops.duplicate_profiles). Nothing while the switch is off.
 */
export async function CompareFlagLink({ flagId }: { flagId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, "candidates.manage") || !(await isFeatureEnabled("ops.duplicate_profiles"))) return null;
  return (
    <p className="mt-1">
      <Link href={profileFlagHref(flagId)} className="inline-flex items-center gap-1.5 text-xs font-medium text-navy underline underline-offset-4">
        <GitCompareArrows aria-hidden="true" className="size-3.5" />
        Compare side by side
      </Link>
    </p>
  );
}
