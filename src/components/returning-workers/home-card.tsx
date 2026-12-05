import { PlaneLanding } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { PillLink, SectionCard } from "@/components/dashboard";
import { intlLocale } from "@/components/jobs/labels";
import { getLocale, getT } from "@/i18n/server";
import { formatDate } from "@/lib/format";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/modules/identity/session";
import { getOwnReturnState, type OwnReturnState } from "@/modules/returning-workers/queries";
import { NEXT_JOB_PATH } from "@/modules/returning-workers/rules";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * People Portal home: "Back home or coming back soon?" for a worker whose verified phone matches a placement (a CV at
 * Departed), and the saved state once they told us. Nothing while switched off, without a linked placement, for a
 * worker who already applied again, or when loading fails. The page renders it for adults only.
 */
export async function ReturningWorkerHomeCard({ user }: { user: SessionUser }) {
  let state: OwnReturnState;
  try {
    if (!(await featureOn("ops.returning_workers"))) return null;
    state = await getOwnReturnState(user);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Returning worker home card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (state.kind !== "linked") return null;
  const [t, locale] = await Promise.all([getT("worker-return"), getLocale()]);
  const date = (iso: string) => formatDate(iso, { timeZone: "UTC", locale: intlLocale(locale) });
  const row = state.row && state.row.status !== "closed" ? state.row : null;
  const title = !row ? t("home.title") : row.status === "available" ? t("home.availableTitle") : t("home.abroadTitle", { date: date(row.contractEndsOn ?? state.placement.departedOn) });
  const text = !row ? t("home.text") : row.status === "available" ? t("home.availableText", { date: date(row.availableFrom ?? state.placement.departedOn) }) : t("home.abroadText");
  return (
    <SectionCard title={title} icon={PlaneLanding}>
      <div className="space-y-3" data-testid="next-job-home-card">
        <p className="text-sm text-muted-foreground">{text}</p>
        <PillLink action={{ label: row ? t("home.update") : t("home.open"), href: NEXT_JOB_PATH, variant: row ? "secondary" : "primary" }} />
      </div>
    </SectionCard>
  );
}
