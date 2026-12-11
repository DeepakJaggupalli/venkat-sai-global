/**
 * Employer scorecard zod schemas (client-safe): the list's query string and the scorecard id. Sorting is whitelisted
 * with parseSort(SCORECARD_SORTS) and paging goes through parsePage, both on the page.
 */
import { z } from "zod";

import { SCORECARD_TABS } from "./constants";

export const SCORECARD_SEARCH_MAX = 100;

export const scorecardListSchema = z.object({
  tab: z.enum(SCORECARD_TABS).catch("all"),
  /** Employer name; a blank or too long search is ignored. */
  q: z
    .string()
    .trim()
    .max(SCORECARD_SEARCH_MAX)
    .optional()
    .catch(undefined)
    .transform((v) => v || undefined),
});
export type ScorecardListFilters = z.output<typeof scorecardListSchema>;

export const scorecardIdSchema = z.uuid();
