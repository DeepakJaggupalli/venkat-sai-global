import { STAFF_SAVED_FILTER_NAME_MAX, STAFF_SAVED_FILTER_QUERY_MAX, type StaffSavedFilter } from "@/db/schema/staff-table-views";

import type { TableToolColumn, TableToolDef } from "./registry";

/** Pure table-tools rules (client-safe): the saved query, the hidden columns and the stored saved filters. */

/** Longest single filter value kept in a saved filter (longer values are left out). */
export const FILTER_VALUE_MAX = 200;
/** Most hidden columns stored per list (the database check allows 40). */
export const HIDDEN_COLUMNS_MAX = 40;

/**
 * The list's own filters from a query string or URL params: whitelisted parameters only (never page), values trimmed,
 * empty or over-long values left out, in registry order so the same filters always give the same string.
 */
export function filterQuery(def: Pick<TableToolDef, "params">, source: URLSearchParams | string): string {
  const input = typeof source === "string" ? new URLSearchParams(source.replace(/^\?/, "")) : source;
  const out = new URLSearchParams();
  for (const { param } of def.params) {
    for (const raw of input.getAll(param)) {
      const value = raw.trim();
      if (value && value.length <= FILTER_VALUE_MAX) out.append(param, value);
    }
  }
  return out.toString();
}

/** Column ids a staff member may hide: known to the list, not required, each once, at most HIDDEN_COLUMNS_MAX. */
export function cleanHidden(columns: readonly TableToolColumn[], ids: readonly string[]): string[] {
  const hideable = new Set(columns.filter((c) => !c.required).map((c) => c.id));
  return [...new Set(ids)].filter((id) => hideable.has(id)).slice(0, HIDDEN_COLUMNS_MAX);
}

/** Saved filters read back from the database: well-formed entries only, queries re-cleaned, empty ones dropped. */
export function cleanSavedFilters(def: Pick<TableToolDef, "params">, value: unknown): StaffSavedFilter[] {
  if (!Array.isArray(value)) return [];
  const out: StaffSavedFilter[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const { id, name, query } = item as Record<string, unknown>;
    if (typeof id !== "string" || typeof name !== "string" || typeof query !== "string") continue;
    const clean = filterQuery(def, query);
    if (!id || !name.trim() || !clean || clean.length > STAFF_SAVED_FILTER_QUERY_MAX) continue;
    out.push({ id, name: name.trim().slice(0, STAFF_SAVED_FILTER_NAME_MAX), query: clean });
  }
  return out;
}

/** Is this name already used by another saved filter of the list (case and spacing ignored)? */
export function nameTaken(filters: readonly StaffSavedFilter[], name: string, exceptId?: string): boolean {
  const key = name.trim().replace(/\s+/g, " ").toLowerCase();
  return filters.some((f) => f.id !== exceptId && f.name.trim().replace(/\s+/g, " ").toLowerCase() === key);
}
