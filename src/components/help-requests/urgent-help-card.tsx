import { Siren } from "lucide-react";
import Link from "next/link";

import { getT } from "@/i18n/server";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/modules/identity/session";
import { getPortalHelpContext } from "@/modules/help-requests/queries";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * People Portal home card for workers abroad (a Departed CV linked by verified phone) or anyone with an open help
 * request: one button to /talent/need-help. Hidden for minors and while ops.help_requests is off; fails soft.
 * data-analytics-ignore keeps this welfare signal out of analytics (clicks, heatmaps, session insights).
 */
export async function UrgentHelpCard({ user, minor }: { user: SessionUser; minor: boolean }) {
  if (minor || !(await featureOn("ops.help_requests"))) return null;
  const ctx = await getPortalHelpContext(user).catch((error: unknown) => {
    logger.warn("Urgent help card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  });
  if (!ctx || (!ctx.openRequest && ctx.linkedCv?.status !== "departed")) return null;
  const t = await getT("worker-help");
  return (
    <section aria-labelledby="urgent-help-title" className="flex flex-col gap-4 rounded-2xl border border-danger-strong/25 bg-danger-soft p-5 sm:flex-row sm:items-center sm:justify-between" data-testid="urgent-help-card" data-analytics-ignore>
      <div className="min-w-0 space-y-1">
        <h2 id="urgent-help-title" className="flex items-center gap-2 font-heading text-lg font-semibold text-foreground">
          <Siren aria-hidden="true" className="size-5 shrink-0 text-danger-strong" />
          {t("card.title")}
        </h2>
        <p className="text-sm text-foreground">{ctx.openRequest ? t("card.open", { code: ctx.openRequest.code }) : t("card.body")}</p>
      </div>
      <Link
        href="/talent/need-help"
        className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-danger-strong px-6 font-semibold text-white hover:bg-danger-strong/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {t("card.button")}
      </Link>
    </section>
  );
}
