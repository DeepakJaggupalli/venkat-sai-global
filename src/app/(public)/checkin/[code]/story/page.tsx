import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { LanguageSwitch } from "@/components/public/language-switch";
import { StoryWorkspace } from "@/components/worker-stories/story-workspace";
import { LOCALES } from "@/i18n/config";
import type { SearchParams } from "@/lib/http";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";
import { getStoryT } from "@/modules/worker-stories/i18n";
import { getStoryOwnerView } from "@/modules/worker-stories/worker";

export const metadata: Metadata = { title: "My story", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * "Share your story" from a worker's private check-in link (sent on WhatsApp), in English, Hindi or Telugu (?lang=,
 * else the saved language). The check-in code is the credential: the story is linked to the CV behind it, never to
 * anything typed here. Also where the worker answers a suggested wording, changes their choices or removes the story.
 * Writing and changing need both the stories and the check-in switches; while either is off the page exists only
 * for a worker who has a story, and offers only its removal (withdrawing consent must stay as easy as giving it).
 */
export default async function CheckinStoryPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SearchParams> }) {
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const [view, on] = await Promise.all([getStoryOwnerView({ via: "checkin", code }), enabledFeatures()]);
  const checkinsOn = on.has("ops.worker_checkins");
  const canWrite = on.has("site.worker_stories") && checkinsOn;
  if (!view?.code || (!canWrite && !view.story)) notFound();
  const { t, locale } = await getStoryT(sp.lang);
  const countries = view.eligible && canWrite ? await countryOptions() : [];
  const base = `/checkin/${view.code}`;

  return (
    <div lang={locale} className="container-page max-w-2xl space-y-6 py-10 sm:py-14" data-testid="checkin-story-page">
      <LanguageSwitch path={`${base}/story`} locale={locale} label={t("language")} locales={LOCALES} />
      <header className="space-y-2">
        <p className="label-dot">{t("checkin.title")}</p>
        <h1 className="font-display text-3xl text-foreground">{t("hello", { name: view.firstName })}</h1>
        <p className="text-muted-foreground">{t("page.intro")}</p>
      </header>
      <StoryWorkspace view={view} t={t} locale={locale} countries={countries} canWrite={canWrite} />
      {checkinsOn ? (
        <p className="text-sm">
          <Link href={`${base}?lang=${locale}`} className="font-semibold text-foreground underline underline-offset-4">
            {t("checkin.back")}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
