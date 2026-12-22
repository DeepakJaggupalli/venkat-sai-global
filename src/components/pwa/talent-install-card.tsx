import { Smartphone } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { PillLink, SectionCard } from "@/components/dashboard";
import { talentLinkOn } from "@/app/talent/_lib/link-features";
import { InstallAppButton } from "@/components/public/install-app-button";
import type { Locale } from "@/i18n/config";
import type { TFunction } from "@/i18n/server";
import { logger } from "@/lib/logger";
import { workerOfflineT } from "@/modules/pwa/i18n";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { APP_PAGE_PATH } from "@/modules/worker-tools/registry";

type CardData = { t: TFunction; appPage: boolean };

async function loadCard(locale: Locale): Promise<CardData | null> {
  try {
    const on = await enabledFeatures();
    if (!on.has("talent.install_app")) return null;
    return { t: await workerOfflineT(locale), appPage: talentLinkOn(on, APP_PAGE_PATH) };
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Install app home card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
}

/**
 * People Portal home (talent.install_app, which also needs site.install_app): the install button with translated
 * labels and a link to the Get the app page. The card is shown only when the button or the iPhone tip renders (the
 * browser can install and the app is not installed yet), so it never shows an empty box. Adults only (the page).
 */
export async function TalentInstallCard({ locale }: { locale: Locale }) {
  const data = await loadCard(locale);
  if (!data) return null;
  const { t, appPage } = data;
  return (
    <SectionCard
      title={t("talent.title")}
      description={t("talent.description")}
      icon={Smartphone}
      className="hidden has-[[data-testid^=install-app]]:flex"
    >
      <div className="flex flex-wrap items-center gap-3" data-testid="talent-install-app">
        <InstallAppButton labels={{ install: t("install.button"), iosTip: t("install.iosTip") }} />
        {appPage ? <PillLink action={{ label: t("talent.more"), href: `${APP_PAGE_PATH}?lang=${locale}`, variant: "secondary" }} /> : null}
      </div>
    </SectionCard>
  );
}
