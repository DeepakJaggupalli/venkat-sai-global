"use server";

import { revalidatePath } from "next/cache";

import type { FeatureKey } from "@/config/features";
import type { StaffTableKey } from "@/db/schema/staff-table-views";
import { createAction, ok } from "@/lib/actions";
import { requireStaff, type StaffContext } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { tableTool } from "./registry";
import { deleteFilterSchema, densitySchema, hiddenColumnsSchema, renameFilterSchema, saveFilterSchema } from "./schemas";
import { deleteFilter, renameFilter, saveDensity, saveFilter, saveHiddenColumns } from "./service";

/**
 * Table tools actions (the View and Saved filters menus). Each checks the master switch and its own part, then the
 * staff member with the list's own view permission, then calls the service (which re-checks and writes only the
 * caller's own row).
 */

async function guard(key: StaffTableKey, part: FeatureKey): Promise<StaffContext> {
  await assertFeature("admin.table_tools", part);
  return requireStaff(tableTool(key).permission);
}

export const saveHiddenColumnsAction = createAction(hiddenColumnsSchema, async (input) => {
  const ctx = await guard(input.tableKey, "admin.table_columns");
  await saveHiddenColumns(ctx, input);
  revalidatePath(tableTool(input.tableKey).path);
  return ok(undefined, "Columns saved");
});

export const saveDensityAction = createAction(densitySchema, async (input) => {
  const ctx = await guard(input.tableKey, "admin.table_density");
  await saveDensity(ctx, input);
  revalidatePath(tableTool(input.tableKey).path);
  return ok(undefined, input.density === "compact" ? "Compact rows" : "Comfortable rows");
});

export const saveFilterAction = createAction(saveFilterSchema, async (input) => {
  const ctx = await guard(input.tableKey, "admin.table_saved_filters");
  const saved = await saveFilter(ctx, input);
  revalidatePath(tableTool(input.tableKey).path);
  return ok(saved, `Saved "${input.name}"`);
});

export const renameFilterAction = createAction(renameFilterSchema, async (input) => {
  const ctx = await guard(input.tableKey, "admin.table_saved_filters");
  await renameFilter(ctx, input);
  revalidatePath(tableTool(input.tableKey).path);
  return ok(undefined, "Saved filter renamed");
});

export const deleteFilterAction = createAction(deleteFilterSchema, async (input) => {
  const ctx = await guard(input.tableKey, "admin.table_saved_filters");
  await deleteFilter(ctx, input);
  revalidatePath(tableTool(input.tableKey).path);
  return ok(undefined, "Saved filter deleted");
});
