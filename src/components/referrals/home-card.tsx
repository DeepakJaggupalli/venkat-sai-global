import { Gift } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { PillLink, SectionCard } from "@/components/dashboard";
import { getLocale } from "@/i18n/server";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/modules/identity/session";
import { WORKER_REFERRALS_PATH } from "@/modules/referrals/attribution";
import { referTranslator } from "@/modules/referrals/i18n";
import { workerReferralHomeSummary } from "@/modules/referrals/worker-queries";
import { enabledFeatures } from "@/modules/settings/feature-gate";

/**
 * People Portal home: "Refer a friend" for a worker with a verified phone, with the number of friends who applied
 * once they have a link. Nothing while either switch is off, without a verified phone, or when loading fails. The
 * page renders it for adults only. No reward wording.
 */
export async function ReferFriendHomeCard({ user }: { user: SessionUser }) {
  let summary: { hasLink: boolean; applied: number } | null;
  try {
    const on = await enabledFeatures();
    if (!on.has("site.referrals") || !on.has("talent.refer_friend")) return null;
    summary = await workerReferralHomeSummary(user);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Refer a friend home card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!summary) return null;
  const t = referTranslator(await getLocale());
  return (
    <SectionCard title={t("home.title")} icon={Gift}>
      <div className="space-y-3" data-testid="refer-friend-home-card">
        <p className="text-sm text-muted-foreground">{summary.hasLink && summary.applied > 0 ? t("list.count", { count: summary.applied }) : t("home.text")}</p>
        <PillLink action={{ label: summary.hasLink ? t("home.see") : t("home.open"), href: WORKER_REFERRALS_PATH, variant: summary.hasLink ? "secondary" : "primary" }} />
      </div>
    </SectionCard>
  );
}
