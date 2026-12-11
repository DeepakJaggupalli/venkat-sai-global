import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { LanguageSwitch } from "@/components/public/language-switch";
import { WorkerReferralPanel } from "@/components/referrals/worker-referral-panel";
import { LOCALES } from "@/i18n/config";
import type { SearchParams } from "@/lib/http";
import { checkinReferralPath } from "@/modules/referrals/attribution";
import { getReferT } from "@/modules/referrals/i18n";
import { getCheckinReferralLinkAction } from "@/modules/referrals/worker-actions";
import { getCheckinReferrals, workerReferSafetyLinks } from "@/modules/referrals/worker-queries";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Refer a friend", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * "Refer a friend" from a worker's private check-in link (sent on WhatsApp), in English, Hindi or Telugu (?lang=,
 * else the saved language). The check-in code is the credential: the link is made for the number on the worker's CV
 * with one tap, never from a number typed here. Anyone holding the link sees the friends' first names and stages
 * only. No reward wording.
 */
export default async function CheckinReferPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.worker_checkins", "site.referrals", "talent.refer_friend");
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const data = await getCheckinReferrals(code);
  if (!data) notFound();
  const { t, locale } = await getReferT(sp.lang);
  const links = await workerReferSafetyLinks(locale);

  return (
    <div lang={locale} className="container-page max-w-xl space-y-6 py-10 sm:py-14" data-testid="checkin-refer-page">
      <LanguageSwitch path={checkinReferralPath(data.code)} locale={locale} label={t("language")} locales={LOCALES} />
      <header className="space-y-2">
        <p className="label-dot">{t("eyebrow")}</p>
        <h1 className="font-display text-3xl text-foreground">{t("hello", { name: data.firstName })}</h1>
        <p className="text-muted-foreground">{t("page.intro")}</p>
      </header>
      <WorkerReferralPanel
        view={data.view}
        t={t}
        locale={locale}
        action={getCheckinReferralLinkAction}
        hidden={{ code: data.code, lang: locale }}
        checkin
        safeLink={links.safeLink}
        moneyLink={links.moneyLink}
      />
      <p className="text-sm">
        <Link href={`/checkin/${data.code}?lang=${locale}`} className="font-semibold text-foreground underline underline-offset-4">
          {t("checkin.back")}
        </Link>
      </p>
    </div>
  );
}
