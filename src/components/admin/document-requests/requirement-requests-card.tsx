import { FileCheck2 } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { logger } from "@/lib/logger";
import { requirementRequestSummary } from "@/modules/document-requests/queries";
import { ADMIN_PATH, newRequestHref } from "@/modules/document-requests/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";

/**
 * "Document requests" on the requirement page: counts of the requests made for this requirement and "Ask shortlisted
 * people for documents" (the bulk page). Hidden while document requests or employer shortlists are off, without
 * candidates.view, or if loading fails.
 */
export async function RequirementDocumentRequestsCard({ ctx, requirementId }: { ctx: StaffContext; requirementId: string }) {
  if (!staffCan(ctx, ["requirements.view", "candidates.view"])) return null;
  let summary: Awaited<ReturnType<typeof requirementRequestSummary>>;
  try {
    const on = await enabledFeatures();
    if (!on.has("ops.document_requests") || !on.has("ops.employer_shortlists")) return null;
    summary = await requirementRequestSummary(ctx, requirementId);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Requirement document requests card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  const canAsk = staffCan(ctx, "candidates.manage");
  const listHref = `${ADMIN_PATH}?requirement=${requirementId}&show=to_send`;

  return (
    <SectionCard
      id="document-requests"
      title="Document requests"
      icon={<FileCheck2 />}
      description="Ask the people on this requirement's shortlists for documents, each with their own private link."
      action={
        canAsk ? (
          <Button asChild size="sm" variant="outline">
            <Link href={newRequestHref({ requirementId })} data-testid="drq-requirement-ask">
              Ask shortlisted people for documents
            </Link>
          </Button>
        ) : undefined
      }
    >
      {summary.total ? (
        <div className="space-y-2 text-sm" data-testid="drq-requirement-card">
          <p className="text-foreground">
            {summary.open} open · {summary.waitingReview} with documents to review · {summary.completed} complete
            {summary.toSendFirst ? ` · ${summary.toSendFirst} not sent on WhatsApp yet` : ""}
          </p>
          {canAsk ? (
            <Link href={listHref} className="font-medium text-teal-strong underline underline-offset-4">
              Open the send queue for this requirement
            </Link>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No documents asked for this requirement yet.</p>
      )}
    </SectionCard>
  );
}
