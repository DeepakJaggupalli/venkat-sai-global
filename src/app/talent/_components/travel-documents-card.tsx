import { Plane } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { PillLink, SectionCard } from "@/components/dashboard";
import { formatLabel } from "@/components/messages/labels";
import { getT } from "@/i18n/server";
import { logger } from "@/lib/logger";
import type { CandidateProfileRow } from "@/modules/candidates/types";
import type { SessionUser } from "@/modules/identity/session";
import { featureOff } from "@/modules/settings/feature-gate";
import { getTravelHomeSummary } from "@/modules/travel-documents/queries";
import type { TravelHomeSummary } from "@/modules/travel-documents/types";

/** Card copy (worker-travel `home.*`); placeholders are filled here. */
export type TravelHomeLabels = { title: string; yourTurnOne: string; yourTurnOther: string; progress: string; waiting: string; open: string };

/**
 * People Portal home: "Travel documents" while a trip is being prepared (a pre-departure mobilisation, or a website CV
 * at Selected to Ticket linked by the verified phone number). Shows what needs the worker, otherwise how far the
 * checklist is. Renders nothing while the switch is off, when nothing is being prepared, or when loading fails (the
 * dashboard must not break; only the error name is logged).
 */
export async function TravelDocumentsHomeCard({ user, candidate }: { user: SessionUser; candidate: CandidateProfileRow }) {
  if (await featureOff("ops.travel_documents")) return null;
  let summary: TravelHomeSummary | null;
  try {
    summary = await getTravelHomeSummary({ user, candidate });
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Travel documents home card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!summary) return null;
  const t = await getT("worker-travel");
  return (
    <TravelHomeCardView
      summary={summary}
      labels={{ title: t("home.title"), yourTurnOne: t("home.yourTurn_one"), yourTurnOther: t("home.yourTurn_other"), progress: t("home.progress"), waiting: t("home.waiting"), open: t("home.open") }}
    />
  );
}

/** Presentational part (tested with renderToStaticMarkup). */
export function TravelHomeCardView({ summary, labels }: { summary: TravelHomeSummary | null; labels: TravelHomeLabels }) {
  if (!summary) return null;
  return (
    <SectionCard title={labels.title} icon={Plane}>
      <div className="space-y-3" data-testid="travel-home-card">
        {summary.yourTurn ? (
          <p className="text-sm font-semibold text-foreground" data-testid="travel-home-your-turn">
            {formatLabel(summary.yourTurn === 1 ? labels.yourTurnOne : labels.yourTurnOther, { count: summary.yourTurn })}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{labels.waiting}</p>
        )}
        {summary.total ? <p className="text-sm text-muted-foreground">{formatLabel(labels.progress, { done: summary.done, total: summary.total })}</p> : null}
        <PillLink action={{ label: labels.open, href: "/talent/travel", variant: summary.yourTurn ? "primary" : "secondary" }} />
      </div>
    </SectionCard>
  );
}
