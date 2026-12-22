import type { Metadata } from "next";

import { intlLocale } from "@/components/jobs/labels";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { OfflineSavedList } from "@/components/pwa/offline-saved-list";
import type { SearchParams } from "@/lib/http";
import { OFFLINE_PAGE_PATH } from "@/modules/pwa/constants";
import { getWorkerOfflineT, offlineListLabels, WORKER_OFFLINE_LOCALES } from "@/modules/pwa/i18n";
import { offlineLinks, offlinePagesFor } from "@/modules/pwa/queries";
import { requireFeature } from "@/modules/settings/feature-gate";
import { canonicalToolsPath, getWorkerToolsT } from "@/modules/worker-tools/i18n";

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getWorkerOfflineT((await searchParams).lang);
  return buildPageMetadata({ title: t("offline.title"), description: t("offline.meta.description"), path: canonicalToolsPath(OFFLINE_PAGE_PATH, locale), noindex: true });
}

/**
 * /offline (site.offline_tools): the page the service worker shows when the phone has no internet and the page asked
 * for was not saved. Lists the pages saved on this phone with their saved date (read on the device). Saved with the
 * other pages, in the language the worker chose. English, Hindi and Telugu (`?lang=`); not indexed.
 */
export default async function OfflinePage({ searchParams }: Props) {
  await requireFeature("site.offline_tools");
  const { t, locale } = await getWorkerOfflineT((await searchParams).lang);
  const [all, { t: toolsT }] = await Promise.all([offlinePagesFor(locale), getWorkerToolsT(locale)]);
  const entries = all.filter((entry) => entry.id !== "offline");
  const links = offlineLinks(entries, locale, toolsT, t);

  return (
    <div id="offline-page" {...publicLocaleProps(locale)}>
      <PageHero
        eyebrow={t("offline.eyebrow")}
        title={t("offline.title")}
        intro={
          <>
            <p>{t("offline.intro")}</p>
            <p className="mt-3 font-medium text-foreground">{t("mayChange")}</p>
          </>
        }
        after={<LanguageSwitch path={OFFLINE_PAGE_PATH} locale={locale} locales={WORKER_OFFLINE_LOCALES} label={t("language.label")} />}
      />
      <section className="bg-surface-subtle py-12 sm:py-16" aria-labelledby="offline-saved-title">
        <div className="container-page space-y-6">
          <h2 id="offline-saved-title" className="font-heading text-2xl font-semibold text-foreground">
            {t("offline.saved.title")}
          </h2>
          <OfflineSavedList links={links} intlLocale={intlLocale(locale)} labels={offlineListLabels(t)} />
        </div>
      </section>
    </div>
  );
}
