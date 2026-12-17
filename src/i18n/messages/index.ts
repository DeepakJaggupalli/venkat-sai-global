/* Static registry of message catalogues (generated layout; keep in sync with NAMESPACES/LOCALES). */
import { isLocale, type Locale, type Messages, type Namespace, type PublicLocale, type PublicNamespace, type PublicOnlyLocale } from "../config";

import en_common from "./en/common.json";
import en_auth from "./en/auth.json";
import en_talent_dashboard from "./en/talent-dashboard.json";
import en_talent_profile from "./en/talent-profile.json";
import en_talent_jobs from "./en/talent-jobs.json";
import en_talent_training from "./en/talent-training.json";
import en_talent_account from "./en/talent-account.json";
import en_talent_messages from "./en/talent-messages.json";
import en_public_safety from "./en/public-safety.json";
import en_public_marketing from "./en/public-marketing.json";
import en_checkin from "./en/checkin.json";
import en_worker_help from "./en/worker-help.json";
import en_worker_family from "./en/worker-family.json";
import en_worker_return from "./en/worker-return.json";
import en_worker_travel from "./en/worker-travel.json";
import en_staff_check from "./en/staff-check.json";
import en_practice_tests from "./en/practice-tests.json";
import en_worker_salary from "./en/worker-salary.json";
import en_worker_whatsapp from "./en/worker-whatsapp.json";
import en_worker_refer from "./en/worker-refer.json";
import en_walkin_queue from "./en/walkin-queue.json";
import en_offer_check from "./en/offer-check.json";
import en_worker_documents from "./en/worker-documents.json";
import en_worker_story from "./en/worker-story.json";
import en_worker_callback from "./en/worker-callback.json";
import en_worker_travel_steps from "./en/worker-travel-steps.json";
import en_worker_tools from "./en/worker-tools.json";
import en_worker_privacy from "./en/worker-privacy.json";
import en_worker_home from "./en/worker-home.json";
import en_worker_calendar from "./en/worker-calendar.json";
import en_form_fields from "./en/form-fields.json";
import en_worker_english from "./en/worker-english.json";
import en_country_guides from "./en/country-guides.json";
import en_worker_time from "./en/worker-time.json";
import en_worker_notices from "./en/worker-notices.json";
import en_worker_money from "./en/worker-money.json";
import en_worker_journey from "./en/worker-journey.json";
import hi_common from "./hi/common.json";
import hi_auth from "./hi/auth.json";
import hi_talent_dashboard from "./hi/talent-dashboard.json";
import hi_talent_profile from "./hi/talent-profile.json";
import hi_talent_jobs from "./hi/talent-jobs.json";
import hi_talent_training from "./hi/talent-training.json";
import hi_talent_account from "./hi/talent-account.json";
import hi_talent_messages from "./hi/talent-messages.json";
import hi_public_safety from "./hi/public-safety.json";
import hi_public_marketing from "./hi/public-marketing.json";
import hi_checkin from "./hi/checkin.json";
import hi_worker_help from "./hi/worker-help.json";
import hi_worker_family from "./hi/worker-family.json";
import hi_worker_return from "./hi/worker-return.json";
import hi_worker_travel from "./hi/worker-travel.json";
import hi_staff_check from "./hi/staff-check.json";
import hi_practice_tests from "./hi/practice-tests.json";
import hi_worker_salary from "./hi/worker-salary.json";
import hi_worker_whatsapp from "./hi/worker-whatsapp.json";
import hi_worker_refer from "./hi/worker-refer.json";
import hi_walkin_queue from "./hi/walkin-queue.json";
import hi_offer_check from "./hi/offer-check.json";
import hi_worker_documents from "./hi/worker-documents.json";
import hi_worker_story from "./hi/worker-story.json";
import hi_worker_callback from "./hi/worker-callback.json";
import hi_worker_travel_steps from "./hi/worker-travel-steps.json";
import hi_worker_tools from "./hi/worker-tools.json";
import hi_worker_privacy from "./hi/worker-privacy.json";
import hi_worker_home from "./hi/worker-home.json";
import hi_worker_calendar from "./hi/worker-calendar.json";
import hi_form_fields from "./hi/form-fields.json";
import hi_worker_english from "./hi/worker-english.json";
import hi_country_guides from "./hi/country-guides.json";
import hi_worker_time from "./hi/worker-time.json";
import hi_worker_notices from "./hi/worker-notices.json";
import hi_worker_money from "./hi/worker-money.json";
import hi_worker_journey from "./hi/worker-journey.json";
import te_common from "./te/common.json";
import te_auth from "./te/auth.json";
import te_talent_dashboard from "./te/talent-dashboard.json";
import te_talent_profile from "./te/talent-profile.json";
import te_talent_jobs from "./te/talent-jobs.json";
import te_talent_training from "./te/talent-training.json";
import te_talent_account from "./te/talent-account.json";
import te_talent_messages from "./te/talent-messages.json";
import te_public_safety from "./te/public-safety.json";
import te_public_marketing from "./te/public-marketing.json";
import te_checkin from "./te/checkin.json";
import te_worker_help from "./te/worker-help.json";
import te_worker_family from "./te/worker-family.json";
import te_worker_return from "./te/worker-return.json";
import te_worker_travel from "./te/worker-travel.json";
import te_staff_check from "./te/staff-check.json";
import te_practice_tests from "./te/practice-tests.json";
import te_worker_salary from "./te/worker-salary.json";
import te_worker_whatsapp from "./te/worker-whatsapp.json";
import te_worker_refer from "./te/worker-refer.json";
import te_walkin_queue from "./te/walkin-queue.json";
import te_offer_check from "./te/offer-check.json";
import te_worker_documents from "./te/worker-documents.json";
import te_worker_story from "./te/worker-story.json";
import te_worker_callback from "./te/worker-callback.json";
import te_worker_travel_steps from "./te/worker-travel-steps.json";
import te_worker_tools from "./te/worker-tools.json";
import te_worker_privacy from "./te/worker-privacy.json";
import te_worker_home from "./te/worker-home.json";
import te_worker_calendar from "./te/worker-calendar.json";
import te_form_fields from "./te/form-fields.json";
import te_worker_english from "./te/worker-english.json";
import te_country_guides from "./te/country-guides.json";
import te_worker_time from "./te/worker-time.json";
import te_worker_notices from "./te/worker-notices.json";
import te_worker_money from "./te/worker-money.json";
import te_worker_journey from "./te/worker-journey.json";
import or_public_safety from "./or/public-safety.json";
import or_public_marketing from "./or/public-marketing.json";
import ar_public_safety from "./ar/public-safety.json";
import ar_public_marketing from "./ar/public-marketing.json";

export const MESSAGES: Record<Locale, Record<Namespace, Messages>> = {
  en: {
    "common": en_common as Messages,
    "auth": en_auth as Messages,
    "talent-dashboard": en_talent_dashboard as Messages,
    "talent-profile": en_talent_profile as Messages,
    "talent-jobs": en_talent_jobs as Messages,
    "talent-training": en_talent_training as Messages,
    "talent-account": en_talent_account as Messages,
    "talent-messages": en_talent_messages as Messages,
    "public-safety": en_public_safety as Messages,
    "public-marketing": en_public_marketing as Messages,
    "checkin": en_checkin as Messages,
    "worker-help": en_worker_help as Messages,
    "worker-family": en_worker_family as Messages,
    "worker-return": en_worker_return as Messages,
    "worker-travel": en_worker_travel as Messages,
    "staff-check": en_staff_check as Messages,
    "practice-tests": en_practice_tests as Messages,
    "worker-salary": en_worker_salary as Messages,
    "worker-whatsapp": en_worker_whatsapp as Messages,
    "worker-refer": en_worker_refer as Messages,
    "walkin-queue": en_walkin_queue as Messages,
    "offer-check": en_offer_check as Messages,
    "worker-documents": en_worker_documents as Messages,
    "worker-story": en_worker_story as Messages,
    "worker-callback": en_worker_callback as Messages,
    "worker-travel-steps": en_worker_travel_steps as Messages,
    "worker-tools": en_worker_tools as Messages,
    "worker-privacy": en_worker_privacy as Messages,
    "worker-home": en_worker_home as Messages,
    "worker-calendar": en_worker_calendar as Messages,
    "form-fields": en_form_fields as Messages,
    "worker-english": en_worker_english as Messages,
    "country-guides": en_country_guides as Messages,
    "worker-time": en_worker_time as Messages,
    "worker-notices": en_worker_notices as Messages,
    "worker-money": en_worker_money as Messages,
    "worker-journey": en_worker_journey as Messages,
  },
  hi: {
    "common": hi_common as Messages,
    "auth": hi_auth as Messages,
    "talent-dashboard": hi_talent_dashboard as Messages,
    "talent-profile": hi_talent_profile as Messages,
    "talent-jobs": hi_talent_jobs as Messages,
    "talent-training": hi_talent_training as Messages,
    "talent-account": hi_talent_account as Messages,
    "talent-messages": hi_talent_messages as Messages,
    "public-safety": hi_public_safety as Messages,
    "public-marketing": hi_public_marketing as Messages,
    "checkin": hi_checkin as Messages,
    "worker-help": hi_worker_help as Messages,
    "worker-family": hi_worker_family as Messages,
    "worker-return": hi_worker_return as Messages,
    "worker-travel": hi_worker_travel as Messages,
    "staff-check": hi_staff_check as Messages,
    "practice-tests": hi_practice_tests as Messages,
    "worker-salary": hi_worker_salary as Messages,
    "worker-whatsapp": hi_worker_whatsapp as Messages,
    "worker-refer": hi_worker_refer as Messages,
    "walkin-queue": hi_walkin_queue as Messages,
    "offer-check": hi_offer_check as Messages,
    "worker-documents": hi_worker_documents as Messages,
    "worker-story": hi_worker_story as Messages,
    "worker-callback": hi_worker_callback as Messages,
    "worker-travel-steps": hi_worker_travel_steps as Messages,
    "worker-tools": hi_worker_tools as Messages,
    "worker-privacy": hi_worker_privacy as Messages,
    "worker-home": hi_worker_home as Messages,
    "worker-calendar": hi_worker_calendar as Messages,
    "form-fields": hi_form_fields as Messages,
    "worker-english": hi_worker_english as Messages,
    "country-guides": hi_country_guides as Messages,
    "worker-time": hi_worker_time as Messages,
    "worker-notices": hi_worker_notices as Messages,
    "worker-money": hi_worker_money as Messages,
    "worker-journey": hi_worker_journey as Messages,
  },
  te: {
    "common": te_common as Messages,
    "auth": te_auth as Messages,
    "talent-dashboard": te_talent_dashboard as Messages,
    "talent-profile": te_talent_profile as Messages,
    "talent-jobs": te_talent_jobs as Messages,
    "talent-training": te_talent_training as Messages,
    "talent-account": te_talent_account as Messages,
    "talent-messages": te_talent_messages as Messages,
    "public-safety": te_public_safety as Messages,
    "public-marketing": te_public_marketing as Messages,
    "checkin": te_checkin as Messages,
    "worker-help": te_worker_help as Messages,
    "worker-family": te_worker_family as Messages,
    "worker-return": te_worker_return as Messages,
    "worker-travel": te_worker_travel as Messages,
    "staff-check": te_staff_check as Messages,
    "practice-tests": te_practice_tests as Messages,
    "worker-salary": te_worker_salary as Messages,
    "worker-whatsapp": te_worker_whatsapp as Messages,
    "worker-refer": te_worker_refer as Messages,
    "walkin-queue": te_walkin_queue as Messages,
    "offer-check": te_offer_check as Messages,
    "worker-documents": te_worker_documents as Messages,
    "worker-story": te_worker_story as Messages,
    "worker-callback": te_worker_callback as Messages,
    "worker-travel-steps": te_worker_travel_steps as Messages,
    "worker-tools": te_worker_tools as Messages,
    "worker-privacy": te_worker_privacy as Messages,
    "worker-home": te_worker_home as Messages,
    "worker-calendar": te_worker_calendar as Messages,
    "form-fields": te_form_fields as Messages,
    "worker-english": te_worker_english as Messages,
    "country-guides": te_country_guides as Messages,
    "worker-time": te_worker_time as Messages,
    "worker-notices": te_worker_notices as Messages,
    "worker-money": te_worker_money as Messages,
    "worker-journey": te_worker_journey as Messages,
  },
};

/** Public-only languages carry the public namespaces only (no empty portal catalogues); see PUBLIC_ONLY_LOCALES. */
export const PUBLIC_ONLY_MESSAGES: Record<PublicOnlyLocale, Record<PublicNamespace, Messages>> = {
  or: {
    "public-safety": or_public_safety as Messages,
    "public-marketing": or_public_marketing as Messages,
  },
  ar: {
    "public-safety": ar_public_safety as Messages,
    "public-marketing": ar_public_marketing as Messages,
  },
};

/** A public namespace in any public page language (missing keys fall back to English in `translate`). */
export function publicMessages(locale: PublicLocale, namespace: PublicNamespace): Messages {
  return isLocale(locale) ? MESSAGES[locale][namespace] : PUBLIC_ONLY_MESSAGES[locale][namespace];
}
