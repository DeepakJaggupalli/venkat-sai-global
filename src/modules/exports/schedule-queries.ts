import "server-only";

import { and, asc, desc, eq, inArray } from "drizzle-orm";

import { SUPER_ADMIN_ROLE_KEY, type PlatformPermission } from "@/config/permissions";
import { db } from "@/db";
import { exportSchedules, roles, userRoles, users, type ExportScheduleRow } from "@/db/schema";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { getTableView } from "@/modules/table-views/queries";

import { EXPORT_LIST_KEYS, exportList, isExportListKey, listPermission, type ExportListDef, type ExportListKey } from "./centre";

/** Reads of the export centre (request scope: switches through enabledFeatures). */

/** May this staff member download the list (its permission)? Switches are checked separately. */
export function canOpenList(ctx: StaffContext, def: ExportListDef): boolean {
  return staffCan(ctx, listPermission(def), def.mode);
}

/** Lists offered to this staff member: the list's switch (and its parents) on and the list's own permission held. */
export async function availableExportLists(ctx: StaffContext): Promise<ExportListDef[]> {
  const on = await enabledFeatures();
  return EXPORT_LIST_KEYS.map(exportList).filter((def) => on.has(def.feature) && canOpenList(ctx, def));
}

/** Editing a schedule: its creator, or anyone with settings.manage; both need the list's permission. */
export function canEditSchedule(ctx: StaffContext, row: Pick<ExportScheduleRow, "createdByUserId" | "listKey">): boolean {
  if (!isExportListKey(row.listKey) || !canOpenList(ctx, exportList(row.listKey))) return false;
  return row.createdByUserId === ctx.user.id || staffCan(ctx, "settings.manage");
}

export type ExportScheduleListItem = {
  id: string;
  name: string;
  listKey: ExportListKey;
  listLabel: string;
  /** The list's switch is off: no notices go out until it is on again. */
  listOff: boolean;
  format: ExportScheduleRow["format"];
  weekday: number;
  hour: number;
  recipients: number;
  enabled: boolean;
  lastSentAt: Date | null;
  createdByName: string | null;
  canEdit: boolean;
  isRecipient: boolean;
};

/** Schedules of the lists this staff member may open (newest first). */
export async function listExportSchedules(ctx: StaffContext): Promise<ExportScheduleListItem[]> {
  const on = await enabledFeatures();
  const keys = EXPORT_LIST_KEYS.filter((key) => canOpenList(ctx, exportList(key)));
  if (!keys.length) return [];
  const rows = await db
    .select({ schedule: exportSchedules, createdByName: users.displayName })
    .from(exportSchedules)
    .leftJoin(users, eq(users.id, exportSchedules.createdByUserId))
    .where(inArray(exportSchedules.listKey, keys))
    .orderBy(desc(exportSchedules.createdAt), asc(exportSchedules.id));
  return rows.flatMap(({ schedule: s, createdByName }) => {
    if (!isExportListKey(s.listKey)) return [];
    const def = exportList(s.listKey);
    return [
      {
        id: s.id,
        name: s.name,
        listKey: s.listKey,
        listLabel: def.label,
        listOff: !on.has(def.feature),
        format: s.format,
        weekday: s.weekday,
        hour: s.hour,
        recipients: s.recipientUserIds.length,
        enabled: s.enabled,
        lastSentAt: s.lastSentAt,
        createdByName: createdByName ?? null,
        canEdit: canEditSchedule(ctx, s),
        isRecipient: s.recipientUserIds.includes(ctx.user.id),
      },
    ];
  });
}

/** One schedule, or null when it does not exist or the caller may not open its list. */
export async function getExportSchedule(ctx: StaffContext, id: string): Promise<(ExportScheduleRow & { listKey: ExportListKey }) | null> {
  const [row] = await db.select().from(exportSchedules).where(eq(exportSchedules.id, id)).limit(1);
  if (!row || !isExportListKey(row.listKey) || !canOpenList(ctx, exportList(row.listKey))) return null;
  return { ...row, listKey: row.listKey };
}

export async function countExportSchedules(): Promise<number> {
  return db.$count(exportSchedules);
}

export type RecipientOption = { value: string; label: string; description?: string };

/**
 * Active staff who hold the list's permission (super admins hold every permission), and `extra` when given (the own
 * permission of a list's choice, e.g. call-back answers).
 */
export async function exportRecipientOptions(def: ExportListDef, extra?: PlatformPermission): Promise<RecipientOption[]> {
  const rows = await db
    .select({ id: users.id, name: users.displayName, permissions: roles.permissions, roleKey: roles.key })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .innerJoin(roles, and(eq(roles.id, userRoles.roleId), eq(roles.scope, "platform")))
    .where(and(eq(users.isStaff, true), eq(users.status, "active")))
    .orderBy(asc(users.displayName), asc(users.id));
  const byUser = new Map<string, { name: string; permissions: Set<string>; superAdmin: boolean }>();
  for (const r of rows) {
    const entry = byUser.get(r.id) ?? { name: r.name, permissions: new Set<string>(), superAdmin: false };
    if (r.roleKey === SUPER_ADMIN_ROLE_KEY) entry.superAdmin = true;
    for (const p of r.permissions ?? []) entry.permissions.add(p);
    byUser.set(r.id, entry);
  }
  const needed = typeof def.permission === "string" ? [def.permission] : [...def.permission];
  const holds = (e: { permissions: Set<string>; superAdmin: boolean }) =>
    e.superAdmin || ((def.mode === "any" ? needed.some((p) => e.permissions.has(p)) : needed.every((p) => e.permissions.has(p))) && (!extra || e.permissions.has(extra)));
  return [...byUser].filter(([, e]) => holds(e)).map(([id, e]) => ({ value: id, label: e.name }));
}

/** `preset`: one value of the list's choice (which log, form, reference list or dataset), not a saved filter. */
export type SavedFilterOption = { id: string; name: string; query: string; preset?: boolean };

/** Id of a choice value among the filter options (no saved filter id has a colon: they are uuids). */
const CHOICE_ID_PREFIX = "choice:";

/**
 * The filters offered for a list: for a list with a choice, its values this staff member may open (the option's own
 * permission and switch); otherwise the staff member's own saved filters (table tools), when the list has them.
 */
export async function savedFilterOptions(ctx: StaffContext, def: ExportListDef): Promise<SavedFilterOption[]> {
  const choice = def.choice;
  if (choice) {
    const on = await enabledFeatures();
    return choice.options
      .filter((o) => (!o.permission || staffCan(ctx, o.permission)) && (!o.feature || on.has(o.feature)))
      .map((o) => ({ id: `${CHOICE_ID_PREFIX}${o.value}`, name: o.label, query: new URLSearchParams({ [choice.param]: o.value }).toString(), preset: true }));
  }
  if (!def.tableKey) return [];
  const view = await getTableView(ctx, def.tableKey);
  return (view?.savedFilters ?? []).map((f) => ({ id: f.id, name: f.name, query: f.query }));
}
