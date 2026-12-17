import { BEFORE_YOU_FLY, BEFORE_YOU_FLY_SOURCES } from "@/modules/seo-landing/content/before-you-fly";

/**
 * "Do I need emigration clearance (ECR)?" (client-safe, pure). Three answers in, a verdict and a list of finding keys
 * out; every finding names its official source (eMigrate or the Ministry of External Affairs). Facts come only from
 * the reviewed site content: the ECR flag of each country page (`COUNTRIES[].ecr`, passed in as `countries` so the
 * landing-page content stays out of the browser bundle) and the /before-you-fly sources. A destination we have no
 * reviewed page for, or an ECR flag that is not set, is never guessed: "check on eMigrate".
 */

/**
 * Review date shown on the page. The checker only restates the reviewed /before-you-fly facts, so it carries that
 * page's date; when the office compares this wording with eMigrate itself, put the date of that check here.
 */
export const ECR_REVIEWED_ON: string = BEFORE_YOU_FLY.reviewedOn;

export const ECR_PASSPORTS = ["ecr", "ecnr", "unknown"] as const;
export const ECR_PURPOSES = ["employment", "visit", "study_family"] as const;
/** Destination answer for any country without a reviewed country page. */
export const ECR_OTHER_DESTINATION = "other";

export type EcrPassport = (typeof ECR_PASSPORTS)[number];
export type EcrPurpose = (typeof ECR_PURPOSES)[number];

/** Official pages a finding may cite, reused from /before-you-fly (never copied). */
export const ECR_SOURCES = {
  emigrate: BEFORE_YOU_FLY_SOURCES.emigrate.url,
  pbby: BEFORE_YOU_FLY_SOURCES.pbby.url,
  pbsk: BEFORE_YOU_FLY_SOURCES.pbsk.url,
} as const;
export type EcrSourceKey = keyof typeof ECR_SOURCES;
export const ECR_SOURCE_KEYS = Object.keys(ECR_SOURCES) as EcrSourceKey[];

export const ECR_FINDING_KEYS = [
  "needs_clearance",
  "if_ecr_needs_clearance",
  "pbby_compulsory",
  "ecnr_no_clearance",
  "pbby_optional",
  "find_passport",
  "check_country",
  "visit_visa",
  "not_job",
  "agent_registered",
  "help",
] as const;
export type EcrFindingKey = (typeof ECR_FINDING_KEYS)[number];

export const ECR_VERDICTS = ["needed", "not_needed", "find_passport", "check", "do_not_travel"] as const;
export type EcrVerdict = (typeof ECR_VERDICTS)[number];

/** A destination choice: a reviewed country page (slug, short name, its ECR flag). */
export type EcrCountry = { slug: string; name: string; ecr: boolean };
export type EcrFinding = { key: EcrFindingKey; sources: readonly EcrSourceKey[] };
export type EcrAnswers = { passport?: EcrPassport; destination?: string; purpose?: EcrPurpose };
export type EcrOutcome = {
  verdict: EcrVerdict;
  findings: EcrFinding[];
  /** Slug of the chosen country page for `{country}`; null for "other". */
  country: string | null;
};

function finding(key: EcrFindingKey, ...sources: EcrSourceKey[]): EcrFinding {
  return { key, sources };
}

/** Null until all three questions are answered (or for a destination that is not one of the choices). */
export function decideEcr(answers: EcrAnswers, countries: readonly EcrCountry[]): EcrOutcome | null {
  const { passport, destination, purpose } = answers;
  if (!passport || !purpose || !destination) return null;
  const match = countries.find((c) => c.slug === destination);
  if (!match && destination !== ECR_OTHER_DESTINATION) return null;
  const country = match?.slug ?? null;
  const help = finding("help", "pbsk");

  // A job on a visit or tourist visa is the warning, whatever the passport (/before-you-fly, eMigrate).
  if (purpose === "visit") return { verdict: "do_not_travel", findings: [finding("visit_visa", "emigrate"), help], country };
  // Emigration clearance on eMigrate is about going abroad for a job; anything else is checked on eMigrate.
  if (purpose === "study_family") return { verdict: "check", findings: [finding("not_job", "emigrate"), help], country };

  const agent = finding("agent_registered", "emigrate");
  // Only a reviewed country page with its ECR flag set says "needed"; anything else is checked on eMigrate.
  const ecrCountry = match?.ecr === true;
  if (passport === "ecnr") return { verdict: "not_needed", findings: [finding("ecnr_no_clearance", "emigrate"), finding("pbby_optional", "pbby"), agent, help], country };
  if (passport === "unknown") {
    const next = ecrCountry ? finding("if_ecr_needs_clearance", "emigrate") : finding("check_country", "emigrate");
    return { verdict: "find_passport", findings: [finding("find_passport", "emigrate"), next, agent, help], country };
  }
  if (!ecrCountry) return { verdict: "check", findings: [finding("check_country", "emigrate"), agent, help], country };
  return { verdict: "needed", findings: [finding("needs_clearance", "emigrate"), finding("pbby_compulsory", "pbby"), agent, help], country };
}
