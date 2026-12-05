import type { TFunction } from "@/i18n/server";
import type { ActionResult } from "@/lib/actions";

import type { NextJobFormLabels } from "./next-job-form";
import type { WithdrawLabels } from "./withdraw-button";

/**
 * Plain-string labels for the People Portal client components, built on the server from the worker-return namespace
 * (client components get no translator), and the translation of the worker's action results.
 */

export function nextJobFormLabels(t: TFunction): NextJobFormLabels {
  return {
    title: t("form.title"),
    situation: t("form.situation"),
    back: t("form.back"),
    abroad: t("form.abroad"),
    returnedOn: t("form.returnedOn"),
    returnedOnHint: t("form.returnedOnHint"),
    availableFrom: t("form.availableFrom"),
    contractEndsOn: t("form.contractEndsOn"),
    contractEndsOnHint: t("form.contractEndsOnHint"),
    countries: t("form.countries"),
    countriesHint: t("form.countriesHint"),
    trade: t("form.trade"),
    trade2: t("form.trade2"),
    trade3: t("form.trade3"),
    note: t("form.note"),
    noteHint: t("form.noteHint"),
    privacy: t("form.privacy"),
    free: t("form.free"),
    submit: t("form.submit"),
    sending: t("form.sending"),
    cancel: t("form.cancel"),
    errorTitle: t("errors.title"),
  };
}

export function withdrawLabels(t: TFunction): WithdrawLabels {
  return {
    withdraw: t("status.withdraw"),
    title: t("status.withdrawTitle"),
    text: t("status.withdrawText"),
    confirm: t("status.withdrawConfirm"),
    cancel: t("status.withdrawCancel"),
    pending: t("status.withdrawPending"),
  };
}

/** Service error codes the worker can meet, and the catalogue key that explains each. */
const CODE_KEYS: Record<string, string> = {
  rate_limited: "errors.tooMany",
  not_found: "errors.notLinked",
  new_journey: "errors.newJourney",
  nothing_open: "errors.nothingOpen",
  feature_off: "errors.off",
  minor: "errors.minor",
  age_confirmation_required: "errors.age",
  guardian_consent_required: "errors.minor",
  invalid_date: "errors.fix",
};

/**
 * A failed result in the worker's language. Field messages are catalogue keys (schemas.ts and the service's date
 * checks); nested paths ("trades.1") are reported on their field. Unknown codes get the generic text so no English
 * reaches the worker.
 */
export function translateWorkerResult<T>(result: ActionResult<T>, t: TFunction): ActionResult<T> {
  if (result.ok) return result;
  let fieldErrors: Record<string, string[]> | undefined;
  for (const [path, messages] of Object.entries(result.fieldErrors ?? {})) {
    const field = path.split(".")[0] ?? path;
    fieldErrors ??= {};
    const list = (fieldErrors[field] ??= []);
    for (const message of messages) {
      const text = t(message);
      if (!list.includes(text)) list.push(text);
    }
  }
  const key = (result.code && CODE_KEYS[result.code]) ?? (fieldErrors ? "errors.fix" : "errors.generic");
  return { ok: false, error: t(key), fieldErrors, code: result.code };
}
