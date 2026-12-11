import { Gift } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import type { Locale } from "@/i18n/config";
import { logger } from "@/lib/logger";
import { checkinReferralPath } from "@/modules/referrals/attribution";
import { referTranslator } from "@/modules/referrals/i18n";
import { enabledFeatures } from "@/modules/settings/feature-gate";

/**
 * "Know someone who wants a job abroad?" on the worker's private check-in page, linking to the refer page of the same
 * check-in code in the page's language. Nothing while a switch is off or if loading fails.
 */
export async function ReferFriendCheckinCard({ code, locale }: { code: string; locale: Locale }) {
  try {
    const on = await enabledFeatures();
    if (!on.has("site.referrals") || !on.has("talent.refer_friend")) return null;
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Refer a friend check-in card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  const t = referTranslator(locale);
  return (
    <section aria-labelledby="refer-link-title" className="space-y-3 rounded-3xl border border-border bg-white p-5" data-testid="refer-friend-checkin-card">
      <h2 id="refer-link-title" className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <Gift aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
        {t("checkin.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("checkin.text")}</p>
      <Link
        href={checkinReferralPath(code, locale)}
        className="inline-flex min-h-12 items-center justify-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {t("checkin.button")}
      </Link>
    </section>
  );
}
