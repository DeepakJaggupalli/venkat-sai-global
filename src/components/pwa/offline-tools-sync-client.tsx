"use client";

import { WifiOff } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";

import { fillLabel } from "@/components/public/practice-tests/labels";
import { isLocale, type Locale } from "@/i18n/config";
import type { OfflineBannerLabels } from "@/modules/pwa/types";

import { clearOffline, fetchOfflineList, formatSavedDate, hasOfflineCopies, offlineSupported, parseSaved, pruneOffline, saveOffline, savedSnapshot, subscribeSaved, type SavedState } from "./offline-client";

const DAY_MS = 86_400_000;

// One refresh attempt per page load (the layout stays mounted across client navigations).
let refreshTried = false;

function subscribeOnline(listener: () => void): () => void {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

const onlineSnapshot = () => navigator.onLine;
const noop = () => () => undefined;

/** The language of the page content (translated pages set `lang` on their wrapper inside <main>). */
function pageLocale(): string {
  return document.querySelector("#main-content [lang]")?.getAttribute("lang") ?? "en";
}

/**
 * Asks /offline/list which pages to keep: off (404) or nothing left removes every copy; copies older than
 * `refreshDays` are saved again; otherwise only pages whose switch was turned off are dropped.
 */
async function refresh(state: SavedState, refreshDays: number): Promise<void> {
  const paths = await fetchOfflineList(state.lang);
  if (paths === null || paths.length === 0) return clearOffline();
  if (Date.now() - Date.parse(state.at) >= refreshDays * DAY_MS) await saveOffline(paths, state.lang, () => undefined);
  else await pruneOffline(paths);
}

/**
 * Public layout: keeps the offline copies in step with the switches. On: when this device saved pages before, checks
 * /offline/list once per page load while online (saves again when the copies are older than `refreshDays`, else drops
 * pages whose switch was turned off); offline, a banner says the page is a saved copy and its date. Off: removes any saved copies. Never registers a service worker by itself when
 * nothing was saved.
 */
export function OfflineToolsSyncClient({ enabled, refreshDays, labels }: { enabled: boolean; refreshDays?: number; labels?: Record<Locale, OfflineBannerLabels & { intlLocale: string }> }) {
  const saved = parseSaved(useSyncExternalStore(subscribeSaved, savedSnapshot, () => null));
  const online = useSyncExternalStore(subscribeOnline, onlineSnapshot, () => true);
  const locale = useSyncExternalStore(noop, pageLocale, () => "en");

  useEffect(() => {
    if (!offlineSupported()) return;
    if (!enabled) {
      void hasOfflineCopies()
        .then((has) => (has || savedSnapshot() ? clearOffline() : undefined))
        .catch(() => undefined);
      return;
    }
    const state = parseSaved(savedSnapshot());
    if (!state || !refreshDays || refreshTried || !navigator.onLine) return;
    refreshTried = true;
    void refresh(state, refreshDays).catch(() => undefined);
  }, [enabled, refreshDays]);

  if (!enabled || online || !saved || !labels) return null;
  const text = labels[isLocale(locale) ? locale : "en"];
  return (
    <div role="status" className="fixed bottom-3 left-3 right-20 z-40 max-w-xl rounded-2xl border border-border bg-white p-4 text-sm text-foreground shadow-card print:hidden" data-testid="offline-banner">
      <p className="flex items-start gap-2">
        <WifiOff aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span>
          {fillLabel(text.offline, { date: formatSavedDate(saved.at, text.intlLocale) })} {text.mayChange}
        </span>
      </p>
    </div>
  );
}
