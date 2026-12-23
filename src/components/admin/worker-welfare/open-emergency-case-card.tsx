import { Ambulance } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { featureOff } from "@/modules/settings/feature-gate";
import { EMERGENCY_STATUS_LABELS, EMERGENCY_STATUS_TONE } from "@/modules/worker-welfare/labels";
import { casesForHelpRequest } from "@/modules/worker-welfare/queries";
import { EMERGENCIES_PATH, EMERGENCY_FROM_HELP_FEATURE, EMERGENCY_PERMISSION } from "@/modules/worker-welfare/rules";

/**
 * "Emergency case" on a help request: the cases already opened from it and a button that opens a new case with the
 * worker, CV and country filled in (the help request's own status is not changed). Nothing while the switch (or its
 * parents, emergency cases and help requests) is off, without candidates.manage, or if loading fails.
 */
export async function OpenEmergencyCaseCard({ helpRequestId }: { helpRequestId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, EMERGENCY_PERMISSION)) return null;
  let cases: Awaited<ReturnType<typeof casesForHelpRequest>>;
  try {
    if (await featureOff(EMERGENCY_FROM_HELP_FEATURE)) return null;
    cases = await casesForHelpRequest(ctx, helpRequestId);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Open emergency case card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }

  return (
    <div data-testid="open-emergency-case">
      <SectionCard title="Emergency case" icon={<Ambulance aria-hidden="true" />} description="For a worker in hospital, in a legal problem, missing, or who died: a case with a checklist, the official contacts and a timeline.">
        <div className="space-y-3 text-sm">
          {cases.length ? (
            <ul className="space-y-2">
              {cases.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2">
                  <Link href={`${EMERGENCIES_PATH}/${c.id}`} className="font-medium text-teal-strong underline underline-offset-4">
                    {c.code}
                  </Link>
                  <StatusBadge tone={EMERGENCY_STATUS_TONE[c.status]} size="sm">
                    {EMERGENCY_STATUS_LABELS[c.status]}
                  </StatusBadge>
                </li>
              ))}
            </ul>
          ) : null}
          <Button asChild variant="outline" size="sm" className="min-h-11 md:min-h-8">
            <Link href={`${EMERGENCIES_PATH}/new?helpRequest=${helpRequestId}`} data-testid="open-emergency-case-link">
              <Ambulance aria-hidden="true" />
              {cases.length ? "Open another case" : "Open emergency case"}
            </Link>
          </Button>
        </div>
      </SectionCard>
    </div>
  );
}
