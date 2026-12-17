import "server-only";

import { BEFORE_YOU_FLY_SOURCES } from "@/modules/seo-landing/content/before-you-fly";
import { PASSPORT_SEVA } from "@/modules/travel-documents/sources";

/**
 * Official sites the photo checker points to for their own photo and document rules (links only, no rule is copied).
 * Server-only, read by the page and passed as plain hrefs, so the landing content stays out of client bundles.
 */
export const PHOTO_OFFICIAL_LINKS = {
  passportSeva: PASSPORT_SEVA.url,
  emigrate: BEFORE_YOU_FLY_SOURCES.emigrate.url,
} as const;
export type PhotoOfficialLink = keyof typeof PHOTO_OFFICIAL_LINKS;
