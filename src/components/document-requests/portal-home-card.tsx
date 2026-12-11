import { FileCheck2 } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { PillLink, SectionCard } from "@/components/dashboard";
import { formatLabel } from "@/components/messages/labels";
import { getT } from "@/i18n/server";
import { logger } from "@/lib/logger";
import type { CandidateProfileRow } from "@/modules/candidates/types";
import { getPortalHomeSummary } from "@/modules/document-requests/queries";
import { PORTAL_PATH } from "@/modules/document-requests/rules";
import type { SessionUser } from "@/modules/identity/session";
import { featureOff } from "@/modules/settings/feature-gate";

export type DocumentRequestsHomeLabels = { title: string; countOne: string; countOther: string; checking: string; open: string };

/**
 * People Portal home: "Documents we asked for" while our team waits for documents from the signed-in adult (their
 * profile, or a website CV with their verified phone). Nothing while the switch is off, when nothing is open, or when
 * loading fails (the dashboard must not break; only the error name is logged). The page renders it for adults only.
 */
export async function DocumentRequestsHomeCard({ user, candidate }: { user: SessionUser; candidate: CandidateProfileRow }) {
  if (await featureOff("ops.document_requests")) return null;
  let summary: { toSend: number; checking: number } | null;
  try {
    summary = await getPortalHomeSummary({ user, candidate });
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Document requests home card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!summary) return null;
  const t = await getT("worker-documents");
  return (
    <DocumentRequestsHomeCardView
      summary={summary}
      labels={{ title: t("home.title"), countOne: t("home.count_one"), countOther: t("home.count_other"), checking: t("home.checking"), open: t("home.open") }}
    />
  );
}

/** Presentational part (tested with renderToStaticMarkup). */
export function DocumentRequestsHomeCardView({ summary, labels }: { summary: { toSend: number; checking: number } | null; labels: DocumentRequestsHomeLabels }) {
  if (!summary || (!summary.toSend && !summary.checking)) return null;
  return (
    <SectionCard title={labels.title} icon={FileCheck2}>
      <div className="space-y-3" data-testid="document-requests-home-card">
        {summary.toSend ? (
          <p className="text-sm font-semibold text-foreground">{formatLabel(summary.toSend === 1 ? labels.countOne : labels.countOther, { count: summary.toSend })}</p>
        ) : (
          <p className="text-sm text-muted-foreground">{labels.checking}</p>
        )}
        <PillLink action={{ label: labels.open, href: PORTAL_PATH, variant: summary.toSend ? "primary" : "secondary" }} />
      </div>
    </SectionCard>
  );
}
