import "server-only";

import { z } from "zod";

import { isCalendarDay } from "@/lib/validation";

/**
 * Filters of the export centre's own download routes: only the list's whitelisted keys are read, and a value that is
 * not valid answers 400 with a short text (never a crash, never a silently wider file).
 */

export type ParsedExportFilters<T> = { ok: true; filters: T } | { ok: false; response: Response };

export function parseExportFilters<S extends z.ZodType>(schema: S, params: URLSearchParams, keys: readonly string[]): ParsedExportFilters<z.output<S>> {
  const input = Object.fromEntries(keys.map((key) => [key, params.get(key)?.trim() || undefined]));
  const parsed = schema.safeParse(input);
  if (parsed.success) return { ok: true, filters: parsed.data };
  const field = parsed.error.issues[0]?.path[0];
  return { ok: false, response: new Response(`This filter is not valid${field === undefined ? "" : `: ${String(field)}`}.`, { status: 400 }) };
}

/** An optional calendar day (YYYY-MM-DD, years 1900 to 2099). */
export const optionalDay = z
  .string()
  .regex(/^(?:19|20)\d{2}-\d{2}-\d{2}$/)
  .refine(isCalendarDay)
  .optional();

/** An optional search text. */
export const optionalSearch = (max: number) => z.string().max(max).optional();

/** "Search: "…"" and similar title-row labels, without the empty ones. */
export function filterLabels(labels: readonly (string | null | false | undefined)[]): string[] {
  return labels.filter((v): v is string => Boolean(v));
}

/** A LIKE pattern for user text (wildcards escaped). */
export function likeText(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
