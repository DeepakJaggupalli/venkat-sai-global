import { WifiOff } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { intlLocale } from "@/components/jobs/labels";
import type { Locale } from "@/i18n/config";
import type { TFunction } from "@/i18n/server";
import { logger } from "@/lib/logger";
import { saveOfflineLabels, workerOfflineT } from "@/modules/pwa/i18n";
import { offlinePagesFor } from "@/modules/pwa/queries";
import { featureOn, linkAllowed } from "@/modules/settings/feature-gate";
import { APP_PAGE_PATH } from "@/modules/worker-tools/registry";

import { SaveOfflineButton } from "./save-offline-button";

type CardData = { t: TFunction; paths: string[]; appOn: boolean };

async function loadCard(locale: Locale): Promise<CardData | null> {
  try {
    if (!(await featureOn("site.offline_tools"))) return null;
    const [pages, t, appOn] = await Promise.all([offlinePagesFor(locale), workerOfflineT(locale), linkAllowed(APP_PAGE_PATH)]);
    return pages.length ? { t, paths: pages.map((page) => page.path), appOn } : null;
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Save for offline card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
}

/**
 * Worker tools hub card (site.offline_tools): save the free tools, practice tests, preparation guide and phrasebooks
 * on this phone in the page language, update them or remove them. Nothing while the switch is off, when no page can
 * be saved or when loading fails (the hub then looks as before).
 */
export async function SaveOfflineCard({ locale }: { locale: Locale }) {
  const data = await loadCard(locale);
  if (!data) return null;
  const { t, paths, appOn } = data;
  return (
    <section aria-labelledby="save-offline-title" className="space-y-4 rounded-3xl border border-border bg-white p-6" data-print="hide" data-testid="save-offline-card">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-teal-soft text-teal-strong">
          <WifiOff className="size-5" />
        </span>
        <div className="space-y-1">
          <h2 id="save-offline-title" className="font-heading text-xl font-semibold text-foreground">
            {t("save.title")}
          </h2>
          <p className="text-base text-muted-foreground">{t("save.text")}</p>
        </div>
      </div>
      <SaveOfflineButton paths={paths} locale={locale} intlLocale={intlLocale(locale)} labels={saveOfflineLabels(t)} />
      {appOn ? (
        <p className="text-sm">
          <Link href={`${APP_PAGE_PATH}?lang=${locale}`} className="font-medium text-teal-strong underline-offset-4 hover:underline">
            {t("save.appLink")}
          </Link>
        </p>
      ) : null}
    </section>
  );
}
