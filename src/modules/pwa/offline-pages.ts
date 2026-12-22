/**
 * The public pages workers can save on the phone (client-safe, static). Each page is saved only while its offline
 * switch (`offlineFeature`) and the switch of the page itself (`pageFeature`, plus `featureForPath`) are on; the
 * practice test pages are added from PRACTICE_TESTS by queries.ts. Only public pages that show the same thing to
 * everyone: never a signed-in page, a private link (token) page or a page whose main job is to post a form.
 */
import type { FeatureKey } from "@/config/features";
import { PRACTICE_TESTS_PATH } from "@/modules/practice-tests/content";
import { PREP_GUIDE_PATH } from "@/modules/prep-guide/content";
import { ARABIC_FOR_WORK_PATH } from "@/modules/seo-landing/content/arabic-phrases";
import {
  APP_PAGE_PATH,
  COMPARE_OFFERS_PATH,
  CURRENCY_CONVERTER_PATH,
  ECR_CHECKER_PATH,
  ENGLISH_FOR_WORK_PATH,
  PHOTO_CHECKER_PATH,
  SAVINGS_PLANNER_PATH,
  TIME_CONVERTER_PATH,
  WORKER_TOOLS_PATH,
} from "@/modules/worker-tools/registry";

import { OFFLINE_PAGE_PATH } from "./constants";

export { OFFLINE_CACHE } from "./constants";

export type OfflinePage = {
  /** Also the title key: `tool.<id>.title` in worker-tools (the hub is `hub.title`; see i18n.ts). */
  id: string;
  path: string;
  /** The offline switch that saves this page. */
  offlineFeature: FeatureKey;
  /** The page's own switch (its `requireFeature`). */
  pageFeature: FeatureKey;
  /** The page takes `?lang=en|hi|te`: the copy is saved in the language the worker chose. */
  lang: boolean;
};

export const OFFLINE_PAGES = [
  { id: "tools", path: WORKER_TOOLS_PATH, offlineFeature: "site.offline_tools", pageFeature: "site.worker_tools", lang: true },
  { id: "ecr", path: ECR_CHECKER_PATH, offlineFeature: "site.offline_tools", pageFeature: "site.ecr_checker", lang: true },
  { id: "currency", path: CURRENCY_CONVERTER_PATH, offlineFeature: "site.offline_tools", pageFeature: "site.currency_converter", lang: true },
  { id: "time", path: TIME_CONVERTER_PATH, offlineFeature: "site.offline_tools", pageFeature: "site.time_converter", lang: true },
  { id: "savings", path: SAVINGS_PLANNER_PATH, offlineFeature: "site.offline_tools", pageFeature: "site.savings_planner", lang: true },
  { id: "photo_check", path: PHOTO_CHECKER_PATH, offlineFeature: "site.offline_tools", pageFeature: "site.photo_checker", lang: true },
  { id: "compare_offers", path: COMPARE_OFFERS_PATH, offlineFeature: "site.offline_tools", pageFeature: "site.compare_offers", lang: true },
  { id: "practice_tests", path: PRACTICE_TESTS_PATH, offlineFeature: "site.offline_practice_tests", pageFeature: "site.practice_tests", lang: true },
  { id: "prepare", path: PREP_GUIDE_PATH, offlineFeature: "site.offline_prep_guide", pageFeature: "site.prep_guide", lang: true },
  { id: "arabic", path: ARABIC_FOR_WORK_PATH, offlineFeature: "site.offline_phrasebooks", pageFeature: "site.arabic_phrasebook", lang: false },
  { id: "work_english", path: ENGLISH_FOR_WORK_PATH, offlineFeature: "site.offline_phrasebooks", pageFeature: "site.work_english", lang: true },
  { id: "app", path: APP_PAGE_PATH, offlineFeature: "site.offline_tools", pageFeature: "site.app_page", lang: true },
  // The page the service worker shows offline when the page asked for was not saved.
  { id: "offline", path: OFFLINE_PAGE_PATH, offlineFeature: "site.offline_tools", pageFeature: "site.offline_tools", lang: true },
] as const satisfies readonly OfflinePage[];

export type OfflinePageId = (typeof OFFLINE_PAGES)[number]["id"] | "practice_test";
