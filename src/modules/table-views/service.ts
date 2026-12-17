import "server-only";

import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { STAFF_SAVED_FILTER_QUERY_MAX, staffTableViews, type StaffSavedFilter, type StaffTableDensity, type StaffTableKey } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { forbiddenError, notFoundError } from "@/modules/organizations/errors";
import { getSetting } from "@/modules/settings";

import { menuColumns } from "./queries";
import { tableTool } from "./registry";
import { cleanHidden, cleanSavedFilters, filterQuery, nameTaken } from "./rules";
import type { DeleteFilterInput, DensityInput, HiddenColumnsInput, RenameFilterInput, SaveFilterInput } from "./schemas";

/**
 * Table tools writes: personal working preferences of the signed-in staff member, one row per list, keyed by the
 * session user (never an id from the form). Each write re-checks the list's own view permission. No audit row: the
 * rows hold column ids, a density and whitelisted filter parameters only, never records or personal data.
 */

type Patch = { hiddenColumns?: string[]; density?: StaffTableDensity; savedFilters?: StaffSavedFilter[] };

function guard(ctx: StaffContext, key: StaffTableKey) {
  if (!staffCan(ctx, tableTool(key).permission)) throw forbiddenError();
}

async function upsertOwn(ctx: StaffContext, key: StaffTableKey, patch: Patch, tx: DbOrTx = db): Promise<void> {
  await tx
    .insert(staffTableViews)
    .values({ userId: ctx.user.id, tableKey: key, ...patch })
    .onConflictDoUpdate({ target: [staffTableViews.userId, staffTableViews.tableKey], set: { ...patch, updatedAt: new Date() } });
}

/** Change the saved filters in one transaction (row locked, so two quick clicks never lose a filter). */
async function changeFilters(ctx: StaffContext, key: StaffTableKey, change: (filters: StaffSavedFilter[]) => StaffSavedFilter[]): Promise<void> {
  const def = tableTool(key);
  await db.transaction(async (tx) => {
    const [row] = await tx.select({ savedFilters: staffTableViews.savedFilters }).from(staffTableViews).where(ownRow(ctx, key)).for("update").limit(1);
    await upsertOwn(ctx, key, { savedFilters: change(cleanSavedFilters(def, row?.savedFilters)) }, tx);
  });
}

function ownRow(ctx: StaffContext, key: StaffTableKey) {
  return and(eq(staffTableViews.userId, ctx.user.id), eq(staffTableViews.tableKey, key));
}

export async function saveHiddenColumns(ctx: StaffContext, input: HiddenColumnsInput): Promise<void> {
  guard(ctx, input.tableKey);
  const columns = await menuColumns(input.tableKey);
  const known = new Set(columns.map((c) => c.id));
  if (input.hidden.some((id) => !known.has(id) || columns.find((c) => c.id === id)?.required)) {
    throw new ActionError("That column cannot be hidden on this list.", { code: "invalid_column" });
  }
  await upsertOwn(ctx, input.tableKey, { hiddenColumns: cleanHidden(columns, input.hidden) });
}

export async function saveDensity(ctx: StaffContext, input: DensityInput): Promise<void> {
  guard(ctx, input.tableKey);
  await upsertOwn(ctx, input.tableKey, { density: input.density });
}

export async function saveFilter(ctx: StaffContext, input: SaveFilterInput): Promise<{ id: string }> {
  guard(ctx, input.tableKey);
  const query = filterQuery(tableTool(input.tableKey), input.query);
  if (!query) throw new ActionError("Choose at least one filter before saving.", { code: "empty_filter" });
  if (query.length > STAFF_SAVED_FILTER_QUERY_MAX) throw new ActionError("These filters are too long to save. Remove a few and try again.", { code: "filter_too_long" });
  const max = await getSetting("table_tools.saved_filters_max");
  const id = randomUUID();
  await changeFilters(ctx, input.tableKey, (filters) => {
    if (filters.length >= max) throw new ActionError(`You can keep ${max} saved filters on this list. Delete one first.`, { code: "limit" });
    if (nameTaken(filters, input.name)) throw new ActionError("You already have a saved filter with this name.", { code: "duplicate", fieldErrors: { name: ["Choose another name"] } });
    return [...filters, { id, name: input.name, query }];
  });
  return { id };
}

export async function renameFilter(ctx: StaffContext, input: RenameFilterInput): Promise<void> {
  guard(ctx, input.tableKey);
  await changeFilters(ctx, input.tableKey, (filters) => {
    if (!filters.some((f) => f.id === input.id)) throw notFoundError("This saved filter was already deleted.");
    if (nameTaken(filters, input.name, input.id)) throw new ActionError("You already have a saved filter with this name.", { code: "duplicate", fieldErrors: { name: ["Choose another name"] } });
    return filters.map((f) => (f.id === input.id ? { ...f, name: input.name } : f));
  });
}

export async function deleteFilter(ctx: StaffContext, input: DeleteFilterInput): Promise<void> {
  guard(ctx, input.tableKey);
  await changeFilters(ctx, input.tableKey, (filters) => filters.filter((f) => f.id !== input.id));
}
