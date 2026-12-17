import { Columns3 } from "lucide-react";
import Link from "next/link";

import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { PIPELINE_FEATURE, PIPELINE_VIEW_PERMISSIONS, requirementPipelinePath } from "@/modules/requirement-pipeline/stages";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * "Pipeline board" card in the aside of /admin/requirements/[id]: the way to the board. Renders nothing while
 * ops.requirement_pipeline is off or without the board's permissions (requirements.view + candidates.view).
 */
export async function RequirementPipelineLinkCard({ ctx, requirementId }: { ctx: StaffContext; requirementId: string }) {
  if (!staffCan(ctx, [...PIPELINE_VIEW_PERMISSIONS]) || (await featureOff(PIPELINE_FEATURE))) return null;
  return (
    <SectionCard title="Pipeline board" description="Everyone on this requirement by stage: shortlisted, interviewed, selected, medical, visa and travelled.">
      <Button asChild size="sm" variant="outline" className="w-full">
        <Link href={requirementPipelinePath(requirementId)} data-testid="requirement-pipeline-link">
          <Columns3 aria-hidden="true" />
          Open the pipeline board
        </Link>
      </Button>
    </SectionCard>
  );
}
