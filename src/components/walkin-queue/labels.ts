/**
 * Translated labels of the public token queue pages (client-safe). The server builds them from the `walkin-queue`
 * catalogue (src/modules/walkin-queue/i18n.ts) and passes plain strings to the client components.
 */

/** Error codes the door form explains in the person's language; anything else gets `generic`. */
export const DOOR_ERROR_CODES = ["door_closed", "duplicate", "rate_limited", "feature_off"] as const;
export type DoorErrorCode = (typeof DOOR_ERROR_CODES)[number];

export type DoorFormLabels = {
  firstName: string;
  phone: string;
  phoneHint: string;
  consent: string;
  submit: string;
  sending: string;
  fieldErrors: { firstName: string; phone: string; consent: string };
  errors: Record<DoorErrorCode | "generic", string>;
};

export type TicketLabels = {
  number: string;
  /** "{count} person before you" / "{count} people before you" (the client picks with Intl.PluralRules). */
  aheadOne: string;
  aheadOther: string;
  next: string;
  /** Contains "{counter}". */
  called: string;
  served: string;
  noShow: string;
  skipped: string;
  notSeen: string;
  cancelled: string;
  closed: string;
  keepOpen: string;
  offline: string;
};

/** One language's display words; the screen shows English, Hindi and Telugu together. */
export type DisplayWords = {
  nowServing: string;
  next: string;
  none: string;
  noneWaiting: string;
  closed: string;
  stopped: string;
  offline: string;
  start: string;
  startHint: string;
  /** Contains "{number}" and "{counter}" (announced to screen readers). */
  called: string;
  noFees: string;
};

export type DisplayLabels = { en: DisplayWords; hi: DisplayWords; te: DisplayWords };

/** "{name}"-style placeholders filled on the client. */
export function fillLabel(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (vars[key] !== undefined ? String(vars[key]) : whole));
}
