import { unstable_rethrow } from "next/navigation";

import { logger } from "@/lib/logger";
import { offlineBannerLabelsByLocale } from "@/modules/pwa/i18n";
import { offlineRefreshDays } from "@/modules/pwa/queries";

import { OfflineToolsSyncClient } from "./offline-tools-sync-client";

async function loadSync() {
  try {
    const [refreshDays, labels] = await Promise.all([offlineRefreshDays(), offlineBannerLabelsByLocale()]);
    return { refreshDays, labels };
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Offline tools sync settings failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
}

/**
 * Public layout (site.offline_tools): on, refreshes saved copies every offline_tools.refresh_days and shows the
 * "saved copy" banner while offline; off, removes copies saved earlier on this device (OfflineToolsSyncClient).
 */
export async function OfflineToolsSync({ enabled }: { enabled: boolean }) {
  if (!enabled) return <OfflineToolsSyncClient enabled={false} />;
  const data = await loadSync();
  return data ? <OfflineToolsSyncClient enabled refreshDays={data.refreshDays} labels={data.labels} /> : null;
}
