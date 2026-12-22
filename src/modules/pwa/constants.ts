/**
 * Names shared by the offline copies code on the page and public/sw.js (client-safe, no imports). public/sw.js is plain
 * JavaScript and keeps its own copy of these strings: change both together.
 */

/** Cache Storage name of the saved pages and their /_next/static/ files. Bump the version to drop old copies. */
export const OFFLINE_CACHE = "vsg-offline-v1";

/** Every offline cache starts with this (removing saved copies deletes all of them, old versions included). */
export const OFFLINE_CACHE_PREFIX = "vsg-offline-";

/** localStorage key (this device only): `{ at: ISO date, lang }` of the last save. Nothing is sent to the server. */
export const OFFLINE_SAVED_KEY = "vsg_offline_saved_at";

/** Header the service worker adds to each saved copy: when it was saved (ISO date). */
export const OFFLINE_SAVED_HEADER = "x-vsg-saved-at";

/** Messages the page posts to the service worker. */
export const OFFLINE_SAVE_MESSAGE = "vsg-offline-save";
export const OFFLINE_CLEAR_MESSAGE = "vsg-offline-clear";

/** The page shown when offline and the page asked for was not saved, and the list of pages to save (JSON). */
export const OFFLINE_PAGE_PATH = "/offline";
export const OFFLINE_LIST_PATH = "/offline/list";

/** Bounds of the offline_tools.refresh_days setting (the admin catalog checks the same on save). */
export const OFFLINE_REFRESH_DAYS_MIN = 1;
export const OFFLINE_REFRESH_DAYS_MAX = 30;

/** Bound of the pwa.short_name setting. */
export const PWA_SHORT_NAME_MAX = 12;
