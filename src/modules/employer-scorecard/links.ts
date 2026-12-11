/**
 * Employer scorecard URLs (client-safe). Command Centre only.
 */
import { EMPLOYER_SCORECARD_PATH, type ScorecardTab } from "./constants";

/** One employer's scorecard. */
export function employerScorecardHref(organizationId: string): string {
  return `${EMPLOYER_SCORECARD_PATH}/${organizationId}`;
}

/** The list, on one tab ("all" is the plain list). */
export function employerScorecardListHref(tab?: ScorecardTab): string {
  return tab && tab !== "all" ? `${EMPLOYER_SCORECARD_PATH}?tab=${tab}` : EMPLOYER_SCORECARD_PATH;
}
