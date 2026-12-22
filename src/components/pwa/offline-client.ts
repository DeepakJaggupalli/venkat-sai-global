/**
 * Browser side of the offline copies (client components only): the saved state on this device, the service worker
 * messages (public/sw.js) and the list of pages to keep. Nothing here sends anything about the worker to the server.
 */
import { isLocale, type Locale } from "@/i18n/config";
import { OFFLINE_CACHE, OFFLINE_CACHE_PREFIX, OFFLINE_CLEAR_MESSAGE, OFFLINE_LIST_PATH, OFFLINE_SAVE_MESSAGE, OFFLINE_SAVED_KEY } from "@/modules/pwa/constants";

export type SavedState = { at: string; lang: Locale };
export type SaveProgress = { done: number; total: number };
export type SaveResult = { saved: number; total: number };

export function offlineSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "caches" in window;
}

// ---- saved state (localStorage, this device only) as an external store ----

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function subscribeSaved(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The raw stored value (a string, so React can compare snapshots); parse with parseSaved. */
export function savedSnapshot(): string | null {
  try {
    return window.localStorage.getItem(OFFLINE_SAVED_KEY);
  } catch {
    return null;
  }
}

export function parseSaved(raw: string | null): SavedState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<SavedState>;
    if (typeof value.at !== "string" || Number.isNaN(Date.parse(value.at))) return null;
    return { at: value.at, lang: isLocale(value.lang) ? value.lang : "en" };
  } catch {
    return null;
  }
}

function writeSaved(state: SavedState | null): void {
  try {
    if (state) window.localStorage.setItem(OFFLINE_SAVED_KEY, JSON.stringify(state));
    else window.localStorage.removeItem(OFFLINE_SAVED_KEY);
  } catch {
    // Private mode or storage full: the copies still work, the date is just not shown.
  }
  emit();
}

export function formatSavedDate(at: string, intlLocale: string): string {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(intlLocale, { dateStyle: "medium" }).format(date);
}

// ---- service worker ----

async function activeWorker(): Promise<ServiceWorker | null> {
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const registration = await navigator.serviceWorker.ready;
  return registration.active;
}

/** Saves the pages on this phone (registers /sw.js when needed); progress through `onProgress`. */
export async function saveOffline(paths: readonly string[], lang: Locale, onProgress: (progress: SaveProgress) => void): Promise<SaveResult> {
  const worker = await activeWorker();
  if (!worker) throw new Error("No service worker");
  const result = await new Promise<SaveResult>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (event: MessageEvent<{ type: string; done?: number; saved?: number; total?: number }>) => {
      const data = event.data;
      if (data.type === "progress") onProgress({ done: data.done ?? 0, total: data.total ?? 0 });
      if (data.type === "done") {
        channel.port1.close();
        resolve({ saved: data.saved ?? 0, total: data.total ?? 0 });
      }
    };
    worker.postMessage({ type: OFFLINE_SAVE_MESSAGE, paths: [...paths] }, [channel.port2]);
  });
  if (result.saved > 0) writeSaved({ at: new Date().toISOString(), lang });
  return result;
}

/** Removes every saved copy and the saved date. Never registers a service worker: it only tells one that is there. */
export async function clearOffline(): Promise<void> {
  writeSaved(null);
  if (!offlineSupported()) return;
  const names = await caches.keys();
  await Promise.all(names.filter((name) => name.startsWith(OFFLINE_CACHE_PREFIX)).map((name) => caches.delete(name)));
  const registration = await navigator.serviceWorker.getRegistration("/");
  registration?.active?.postMessage({ type: OFFLINE_CLEAR_MESSAGE });
}

/**
 * Removes saved pages that are no longer in `paths` (their switch was turned off since the last save), so a switch
 * that is turned off stops serving its copies after the next visit, not only after the next refresh. The
 * /_next/static/ files stay until the next complete save replaces them.
 */
export async function pruneOffline(paths: readonly string[]): Promise<void> {
  if (!offlineSupported() || !(await caches.has(OFFLINE_CACHE))) return;
  const keep = new Set(paths.map((path) => new URL(path, window.location.origin).href));
  const cache = await caches.open(OFFLINE_CACHE);
  for (const request of await cache.keys()) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/_next/static/") && !keep.has(url.href)) await cache.delete(request);
  }
}

/** Whether any offline copy is on this device (to clean up after the switch was turned off). */
export async function hasOfflineCopies(): Promise<boolean> {
  if (!offlineSupported()) return false;
  return (await caches.keys()).some((name) => name.startsWith(OFFLINE_CACHE_PREFIX));
}

/** The paths to keep (GET /offline/list). `null` = the feature is off (404); throws on network errors. */
export async function fetchOfflineList(lang: Locale): Promise<string[] | null> {
  const response = await fetch(`${OFFLINE_LIST_PATH}?lang=${lang}`, { cache: "no-store", credentials: "omit" });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Offline list ${response.status}`);
  const body = (await response.json()) as { paths?: unknown };
  return Array.isArray(body.paths) ? body.paths.filter((p): p is string => typeof p === "string") : [];
}
