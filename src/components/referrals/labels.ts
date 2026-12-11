/**
 * Plain-string labels for the worker "Refer a friend" client components (client-safe). The server builds them from
 * the `worker-refer` catalogue (src/modules/referrals/i18n.ts): client components get no translator.
 */
import type { ActionState } from "@/lib/actions";

export type ShareLinkLabels = {
  title: string;
  ready: string;
  copy: string;
  copied: string;
  copiedText: string;
  copyFailed: string;
  whatsapp: string;
  /** Screen-reader note on the WhatsApp link (it opens in a new tab or the app). */
  opensWhatsApp: string;
  /** "Your code: {code}" with the code still to fill in. */
  code: string;
};

/** Error codes the worker refer actions explain in the worker's language; anything else gets `generic`. */
export const WORKER_REFER_ERROR_CODES = ["rate_limited", "paused", "not_found", "feature_off", "verify_phone", "minor"] as const;
export type WorkerReferErrorLabels = Record<(typeof WORKER_REFER_ERROR_CODES)[number] | "generic", string>;

export type GetLinkLabels = {
  button: string;
  sending: string;
  errors: WorkerReferErrorLabels;
  share: ShareLinkLabels;
};

/** A failed result with its message in the worker's language (the server's English text is dropped). */
export function localisedReferFailure<T>(state: ActionState<T>, errors: WorkerReferErrorLabels): ActionState<T> {
  if (!state || state.ok) return state;
  const code = WORKER_REFER_ERROR_CODES.find((c) => c === state.code);
  return { ok: false, error: code ? errors[code] : errors.generic, code: state.code };
}
