/**
 * Staff search: input schemas (client-safe: the palette, the search page and the action share them).
 */
import { z } from "zod";

import { RECORD_SOURCES } from "./sources";

/** Longest search text (matches the print centre and the list searches). */
export const STAFF_SEARCH_Q_MAX = 80;

/** Palette action input: the text and, optionally, only some kinds of record. */
export const staffSearchSchema = z.object({
  q: z.string().trim().min(1).max(STAFF_SEARCH_Q_MAX),
  sources: z.array(z.enum(RECORD_SOURCES)).max(RECORD_SOURCES.length).optional(),
});
export type StaffSearchInput = z.output<typeof staffSearchSchema>;

/** /admin/search?q=: a missing, blank or too long text means "nothing searched yet". */
export const staffSearchPageSchema = z.object({
  q: z.string().trim().min(1).max(STAFF_SEARCH_Q_MAX).optional().catch(undefined),
});
