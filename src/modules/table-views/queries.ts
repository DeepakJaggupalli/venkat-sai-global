import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { staffTableViews, type StaffTableKey, type StaffTableViewRow } from "@/db/schema";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSettings } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { tableTool, type TableToolColumn } from "./registry";
import { cleanHidden, cleanSavedFilters } from "./rules";
import type { TableView } from "./types";

/** The staff member's stored choices for one list (or undefined when they have none yet). */
async function readOwnView(userId: string, key: StaffTableKey): Promise<StaffTableViewRow | undefined> {
  const [row] = await db
    .select()
    .from(staffTableViews)
    .where(and(eq(staffTableViews.userId, userId), eq(staffTableViews.tableKey, key)))
    .limit(1);
  return row;
}

/** Columns the list really shows today (a column tied to a switch drops out while that switch is off). */
export async function menuColumns(key: StaffTableKey): Promise<TableToolColumn[]> {
  const on = await enabledFeatures();
  return tableTool(key).columns.filter((c) => !c.feature || on.has(c.feature));
}

/**
 * Table tools for one list and the signed-in staff member: null while admin.table_tools is off (or without the list's
 * permission), else only the parts whose switches are on. Reads the caller's own row only.
 */
export async function getTableView(ctx: StaffContext, key: StaffTableKey): Promise<TableView | null> {
  const def = tableTool(key);
  const on = await enabledFeatures();
  if (!on.has("admin.table_tools") || !staffCan(ctx, def.permission)) return null;
  const parts = { columns: on.has("admin.table_columns"), density: on.has("admin.table_density"), saved: on.has("admin.table_saved_filters") };
  const [settings, row, columns] = await Promise.all([
    getSettings(["table_tools.saved_filters_max", "table_tools.compact_default"]),
    parts.columns || parts.density || parts.saved ? readOwnView(ctx.user.id, key) : undefined,
    parts.columns ? menuColumns(key) : [],
  ]);
  const officeDensity = settings["table_tools.compact_default"] ? "compact" : "comfortable";
  return {
    key,
    columns,
    hiddenColumns: parts.columns ? cleanHidden(columns, row?.hiddenColumns ?? []) : [],
    density: parts.density ? (row?.density ?? officeDensity) : null,
    sticky: on.has("admin.table_sticky_headers"),
    savedFilters: parts.saved ? cleanSavedFilters(def, row?.savedFilters) : null,
    maxSaved: settings["table_tools.saved_filters_max"],
  };
}
