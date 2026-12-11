import type { FLAG_ANSWERS, GULF_CURRENCIES, ITEM_ANSWERS, OFFER_FLAG_KEYS, OFFER_ITEM_GROUPS, OFFER_ITEM_KEYS, OFFER_LINKS } from "./rules";

/** Types of the offer letter checker (client-safe). */

export type OfferItemKey = (typeof OFFER_ITEM_KEYS)[number];
export type ItemAnswer = (typeof ITEM_ANSWERS)[number];
export type OfferFlagKey = (typeof OFFER_FLAG_KEYS)[number];
export type FlagAnswer = (typeof FLAG_ANSWERS)[number];
export type OfferItemGroup = keyof typeof OFFER_ITEM_GROUPS;
export type OfferLinkKey = keyof typeof OFFER_LINKS;
export type GulfCurrency = (typeof GULF_CURRENCIES)[number];

/** What the worker ticked. Kept in React memory only (never in the URL, storage or cookies). */
export type OfferAnswers = {
  items: Partial<Record<OfferItemKey, ItemAnswer>>;
  flags: Partial<Record<OfferFlagKey, FlagAnswer>>;
};

export type OfferVerdict = "red_flags" | "ask_first" | "all_written";

/** Result of assessOffer: every list keeps the order of OFFER_ITEM_KEYS / OFFER_FLAG_KEYS. */
export type OfferAssessment = {
  red: OfferFlagKey[];
  check: OfferFlagKey[];
  missing: OfferItemKey[];
  unclear: OfferItemKey[];
  /** Offer points with no answer yet. */
  unanswered: OfferItemKey[];
  /** Warning-sign questions with no answer yet. */
  unansweredFlags: OfferFlagKey[];
  clearCount: number;
  total: number;
  verdict: OfferVerdict;
};

/** One usable exchange rate: rupees for one unit x 10,000, and when our office set it (ISO time). */
export type PublicRate = { currency: GulfCurrency; rateE4: number; setAt: string };

/** Result of "Send to our office" (null code: the honeypot answer, nothing was stored). */
export type SendOfferCheckResult = { code: string | null; signedIn: boolean };

/** A link the results may show, resolved on the server (language, switches) with its translated label. */
export type OfferLink = { href: string; label: string; external: boolean };

/** Label props of the client components, built on the server from the offer-check namespace (src/modules/offer-check/i18n.ts). */
export type OfferCheckerLabels = {
  items: {
    title: string;
    intro: string;
    groups: Record<OfferItemGroup, string>;
    answers: Record<ItemAnswer, string>;
    item: Record<OfferItemKey, { label: string; hint: string }>;
  };
  flags: {
    title: string;
    intro: string;
    answers: Record<FlagAnswer, string>;
    flag: Record<OfferFlagKey, { question: string; why: string; do: string }>;
  };
  result: ResultLabels;
  converter: ConverterLabels;
  send: SendFormLabels;
};

export type ResultLabels = {
  title: string;
  empty: string;
  /** "{count} of {total} written clearly" */
  clear: string;
  unanswered: { one: string; other: string };
  redTitle: string;
  redLabel: string;
  checkTitle: string;
  checkLabel: string;
  missingTitle: string;
  unclearTitle: string;
  allWritten: string;
  notGuarantee: string;
  whatToDo: string;
  askTitle: string;
  askIntro: string;
  ask: Record<OfferItemKey, string>;
  askGeneral: string[];
  external: string;
  print: string;
};

export type ConverterLabels = {
  title: string;
  intro: string;
  currency: string;
  basic: string;
  allowances: string;
  allowancesHint: string;
  costs: string;
  costsHint: string;
  /** "Type every amount in {currency}." */
  sameCurrency: string;
  totalLabel: string;
  /** "{amount} a month" */
  total: string;
  /** "About {amount} a month" */
  inr: string;
  /** "1 {currency} = {rate}, set by our office on {date}" */
  rate: string;
  /** "… more than {days} days old …" */
  oldRate: string;
  negative: string;
  disclaimer: string;
  /** "Enter an amount from 0 to {max}." */
  invalid: string;
  tooLarge: string;
};

export type SendFormLabels = {
  title: string;
  intro: string;
  phone: string;
  phoneHint: string;
  phoneAccount: string;
  name: string;
  employer: string;
  comment: string;
  commentHint: string;
  optional: string;
  consent: string;
  minor: string;
  keepNote: string;
  includesSalary: string;
  submit: string;
  sending: string;
  sentTitle: string;
  /** "Your reference is {code}. …" */
  sent: string;
  sentAccount: string;
  whatsappInstead: string;
  whatsappHint: string;
  whatsappLabel: string;
  errors: { title: string; consent: string; phone: string; answers: string; rateLimited: string; off: string; tooLong: string; salary: string; generic: string };
};
