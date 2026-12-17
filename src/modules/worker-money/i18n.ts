import "server-only";

import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { MAX_MONTHLY_AMOUNT, OFFER_RATE_OLD_DAYS } from "@/modules/offer-check/rules";
import { overrideT } from "@/modules/public-text/runtime";
import { getSettings } from "@/modules/settings";

import { PHOTO_CHECK_KEYS, PHOTO_CHECK_MODES, PHOTO_REASONS, type PhotoLimits } from "./photo-rules";
import { MAX_GOAL_AMOUNT, MAX_PLAN_MONTHS, SAVINGS_COST_KEYS } from "./savings";
import type { PhotoCheckerLabels, SavingsPlannerLabels } from "./types";

/**
 * Translator, settings read and client label props of /tools/savings-planner and /tools/photo-checker (the
 * worker-money namespace, server-side only, editable in Website text). `?lang=en|hi|te` picks the page language as on
 * the other worker tools; otherwise the saved People Portal language. Odia and Arabic visitors see English. The shared
 * lines (home, print, language switch, never pay, all tools) come from the worker-tools namespace.
 */
function workerMoneyT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-money"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-money"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getWorkerMoneyT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: await overrideT(workerMoneyT(locale), "worker-money", locale), locale };
}

/** The four photo_check.* settings (bounds are enforced where the owner saves them). */
export async function getPhotoLimits(): Promise<PhotoLimits> {
  const s = await getSettings(["photo_check.photo_min_px", "photo_check.photo_max_kb", "photo_check.scan_min_px", "photo_check.scan_max_kb"]);
  return { photoMinPx: s["photo_check.photo_min_px"], photoMaxKb: s["photo_check.photo_max_kb"], scanMinPx: s["photo_check.scan_min_px"], scanMaxKb: s["photo_check.scan_max_kb"] };
}

const pick = <K extends string>(keys: readonly K[], t: TFunction, prefix: string) => Object.fromEntries(keys.map((k) => [k, t(`${prefix}.${k}`)])) as Record<K, string>;

export function savingsPlannerLabels(t: TFunction): SavingsPlannerLabels {
  return {
    formTitle: t("savings.formTitle"),
    currency: t("savings.currency"),
    noRate: t("savings.noRate"),
    rate: t("savings.rate"),
    oldRate: t("savings.oldRate", { days: OFFER_RATE_OLD_DAYS }),
    salary: t("savings.salary"),
    salaryHint: t("savings.salaryHint"),
    costsLegend: t("savings.costsLegend"),
    costsHint: t("savings.costsHint"),
    costs: pick(SAVINGS_COST_KEYS, t, "savings.cost"),
    sentHome: t("savings.sentHome"),
    sentHomeHint: t("savings.sentHomeHint"),
    goal: t("savings.goal"),
    goalHintInr: t("savings.goalHintInr"),
    goalHintGulf: t("savings.goalHintGulf"),
    months: t("savings.months"),
    monthsHint: t("savings.monthsHint", { max: MAX_PLAN_MONTHS }),
    optional: t("savings.optional"),
    perMonth: t("savings.perMonth"),
    invalidAmount: t("savings.invalidAmount", { max: MAX_MONTHLY_AMOUNT.toLocaleString("en-IN") }),
    invalidGoal: t("savings.invalidGoal", { max: MAX_GOAL_AMOUNT.toLocaleString("en-IN") }),
    invalidMonths: t("savings.invalidMonths", { max: MAX_PLAN_MONTHS }),
    errorsFound: t("savings.errorsFound"),
    empty: t("savings.empty"),
    disclaimer: t("savings.disclaimer"),
    resultTitle: t("savings.resultTitle"),
    costsTotal: t("savings.costsTotal"),
    saving: t("savings.saving"),
    sentHomeResult: t("savings.sentHomeResult"),
    about: t("savings.about"),
    savedOver: t("savings.savedOver"),
    sentOver: t("savings.sentOver"),
    overspent: t("savings.overspent"),
    goalMonths: t("savings.goalMonths"),
    goalYearsMonths: t("savings.goalYearsMonths"),
    goalNever: t("savings.goalNever"),
    rounded: t("savings.rounded"),
    notAdded: t("savings.notAdded"),
  };
}

export function photoCheckerLabels(t: TFunction): PhotoCheckerLabels {
  return {
    modeLegend: t("photo.modeLegend"),
    modes: pick(PHOTO_CHECK_MODES, t, "photo.mode"),
    modeHints: pick(PHOTO_CHECK_MODES, t, "photo.modeHint"),
    choose: t("photo.choose"),
    chooseHint: pick(PHOTO_CHECK_MODES, t, "photo.chooseHint"),
    nothingUploaded: t("photo.nothingUploaded"),
    reading: t("photo.reading"),
    empty: t("photo.empty"),
    resultTitle: t("photo.resultTitle"),
    overall: pick(["ok", "warn", "problem"] as const, t, "photo.overall"),
    previewAlt: t("photo.previewAlt"),
    fileFacts: t("photo.fileFacts"),
    fileType: t("photo.fileType"),
    fileSize: t("photo.fileSize"),
    dimensions: t("photo.dimensions"),
    pixels: t("photo.pixels"),
    checkNames: pick(PHOTO_CHECK_KEYS, t, "photo.check"),
    status: pick(["ok", "warn", "problem"] as const, t, "photo.status"),
    reasons: pick(PHOTO_REASONS, t, "photo.reason"),
    clear: t("photo.clear"),
  };
}
