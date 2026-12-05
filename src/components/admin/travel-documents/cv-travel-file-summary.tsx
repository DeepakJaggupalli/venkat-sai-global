import { CheckCircle2, Circle } from "lucide-react";

import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { CV_DOCUMENT_KIND_LABELS } from "@/modules/operations/cv-submission-schemas";
import { featureOff } from "@/modules/settings/feature-gate";
import { getCvTravelFileForStaff } from "@/modules/travel-documents/queries";
import { isCvTravelStatus } from "@/modules/travel-documents/rules";

const PLURAL: Record<"certificate" | "licence", string> = { certificate: "Certificates", licence: "Licences" };

/**
 * Command Centre CV page, Selected to Ticket: which visa-file documents are received or still needed (passport
 * cover, first and last page, photo) and how many certificates and licences arrived, counted with the worker view's
 * rule (a quarantined file is never received). Kinds only: opening a file still needs a document permission on the
 * documents card below. Nothing without candidates.view, while the switch is off or at other stages.
 */
export async function CvTravelFileSummary({ submissionId, status }: { submissionId: string; status: CvSubmissionStatus }) {
  if (!isCvTravelStatus(status)) return null;
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, "candidates.view") || (await featureOff("ops.travel_documents"))) return null;
  const file = await getCvTravelFileForStaff(ctx, submissionId);
  return (
    <div data-testid="cv-travel-file">
      <SectionCard
        title="Travel file"
        description="Documents needed for the visa file. The worker sees the same list in the People Portal once their phone number is verified, and can add the missing ones there."
        action={
          <StatusBadge tone={file.complete ? "success" : "warning"} size="sm">
            {`${file.done} of ${file.total} received`}
          </StatusBadge>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <ul className="space-y-1.5 text-sm" aria-label="Needed for the visa file">
            {file.required.map((r) => (
              <li key={r.kind} className="flex items-center gap-2">
                {r.received ? <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-success-strong" /> : <Circle aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
                <span>
                  {CV_DOCUMENT_KIND_LABELS[r.kind]}: <span className={r.received ? "text-success-strong" : "font-medium text-warning-strong"}>{r.received ? "Received" : "Needed"}</span>
                </span>
              </li>
            ))}
          </ul>
          <ul className="space-y-1.5 text-sm" aria-label="Sent when the worker has them">
            {file.helpful.map((h) => (
              <li key={h.kind}>
                {PLURAL[h.kind]}: <span className="font-medium">{h.count}</span>
              </li>
            ))}
          </ul>
        </div>
      </SectionCard>
    </div>
  );
}
