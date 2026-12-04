/**
 * Translated labels for the worker check-in page and the People Portal contract prompt (client-safe). The server
 * builds them from the `checkin` catalogue (src/modules/checkins/i18n.ts) and passes plain strings to client forms.
 */
import type { ActionState } from "@/lib/actions";

export type ContractQuestionLabels = {
  question: string;
  hint: string;
  yes: string;
  no: string;
  notSure: string;
  comment: string;
  commentPlaceholder: string;
  private: string;
};

/** Error codes the worker forms explain in the worker's language; anything else gets `generic`. */
export const CHECKIN_ERROR_CODES = ["rate_limited", "not_found", "feature_off"] as const;
export type CheckinErrorLabels = Record<(typeof CHECKIN_ERROR_CODES)[number] | "generic", string>;

export type CheckinFormLabels = {
  questions: { reachedSafely: string; paidOnTime: string; treatedWell: string };
  yes: string;
  no: string;
  message: string;
  send: string;
  sending: string;
  contract: ContractQuestionLabels;
  done: { ok: string; help: string; helpText: string; contract: string; notSaved: string };
  whatsapp: string;
  errors: CheckinErrorLabels;
};

export type ContractPromptLabels = {
  contract: ContractQuestionLabels;
  send: string;
  sending: string;
  thanksOk: string;
  thanksProblem: string;
  errors: CheckinErrorLabels;
};

/**
 * A failed result with its message in the worker's language (the server's English text and field errors are
 * dropped; the forms use required radios, so field errors only come from hand-made requests).
 */
export function localisedFailure<T>(state: ActionState<T>, errors: CheckinErrorLabels): ActionState<T> {
  if (!state || state.ok) return state;
  const code = CHECKIN_ERROR_CODES.find((c) => c === state.code);
  return { ok: false, error: code ? errors[code] : errors.generic, code: state.code };
}
