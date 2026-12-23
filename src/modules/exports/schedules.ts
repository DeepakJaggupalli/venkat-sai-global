import "server-only";

import { and, eq, isNull, lte, ne, or } from "drizzle-orm";

import { db } from "@/db";
import { exportSchedules } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { venueNow } from "@/modules/bookings/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notify } from "@/modules/notifications";
import { loadStaffContextForUser } from "@/modules/privacy/staff-context";
import { getSetting, isFeatureEnabled } from "@/modules/settings";
import { assertFeature, featureOn } from "@/modules/settings/feature-gate";

import { cleanListQuery, EXPORT_FORMAT_LABELS, exportChoiceOption, exportChoiceValue, exportDownloadHref, exportList, exportScheduleDownloadPath, isExportListKey, listPermission } from "./centre";
import { cleanColumnIds } from "./columns";
import { canEditSchedule, canOpenList, countExportSchedules, exportRecipientOptions, getExportSchedule, savedFilterOptions } from "./schedule-queries";
import { KEEP_FILTER, type ExportScheduleInput } from "./schedule-schemas";

/**
 * Weekly exports (exports.schedules). A schedule stores settings only: the list, columns, the list's whitelisted
 * filters, the format, the weekday and hour (India time) and the staff who get it. The task sends each recipient a
 * link; the file is built when they open it, with their own permissions and masking. Recipients must hold the list's
 * permission when the schedule is saved, when the notice is sent and when the link is opened.
 */

const forbidden = () => new ActionError("You do not have permission to change this weekly export.", { code: "forbidden" });

export async function saveExportSchedule(ctx: StaffContext, input: ExportScheduleInput): Promise<{ id: string; created: boolean }> {
  await assertFeature("admin.export_centre", "exports.schedules");
  const def = exportList(input.listKey);
  if (!(await featureOn(def.feature))) throw new ActionError("This list is switched off in the export centre.");
  if (!canOpenList(ctx, def)) throw forbidden();

  const existing = input.id ? await getExportSchedule(ctx, input.id) : null;
  if (input.id && !existing) throw new ActionError("This weekly export no longer exists.", { code: "not_found" });
  if (existing && existing.listKey !== input.listKey) throw new ActionError("The list of a weekly export cannot be changed. Make a new one instead.");
  if (existing && !canEditSchedule(ctx, existing)) throw forbidden();
  if (!existing && (await countExportSchedules()) >= (await getSetting("exports.max_schedules"))) {
    throw new ActionError("The office has reached the most weekly exports allowed (Settings, Export centre). Delete one you no longer need first.");
  }

  const [csvOn, columnsOn, maxRecipients] = await Promise.all([featureOn("exports.csv"), featureOn("exports.columns"), getSetting("exports.max_recipients")]);
  // While CSV is off the form has no file type field: a schedule keeps the type it has (it sends Excel until CSV is on).
  const format = csvOn ? input.format : (existing?.format ?? "xlsx");
  const columns = columnsOn ? cleanColumnIds(def.key, input.columns) : (existing?.columns ?? []);

  let query = "";
  if (input.filter === KEEP_FILTER) query = existing?.query ?? "";
  else if (input.filter) {
    const saved = (await savedFilterOptions(ctx, def)).find((f) => f.id === input.filter);
    if (!saved) throw new ActionError("That saved filter no longer exists.", { fieldErrors: { filter: ["Choose another filter"] } });
    query = cleanListQuery(def, saved.query);
  }
  // A list with a choice (which log, form, reference list or dataset) always names one value the author may open.
  if (def.choice && !exportChoiceValue(def, query)) {
    throw new ActionError(`Choose a ${def.choice.label.toLowerCase()}.`, { fieldErrors: { filter: ["Choose one"] } });
  }
  const option = exportChoiceOption(def, query);

  const recipients = [...new Set(input.recipients)];
  if (recipients.length > maxRecipients) throw new ActionError(`Choose at most ${maxRecipients} people.`, { fieldErrors: { recipients: [`Choose at most ${maxRecipients} people`] } });
  const allowed = new Set((await exportRecipientOptions(def, option?.permission)).map((o) => o.value));
  if (recipients.some((id) => !allowed.has(id))) {
    throw new ActionError("Everyone chosen must be active staff who can open this list.", { fieldErrors: { recipients: ["Choose only people from the list"] } });
  }

  const values = { name: input.name, columns, query, format, weekday: input.weekday, hour: input.hour, recipientUserIds: recipients, enabled: input.enabled, updatedByUserId: ctx.user.id };
  let id: string;
  if (existing) {
    await db.update(exportSchedules).set(values).where(eq(exportSchedules.id, existing.id));
    id = existing.id;
  } else {
    const [row] = await db
      .insert(exportSchedules)
      .values({ ...values, listKey: def.key, createdByUserId: ctx.user.id })
      .returning({ id: exportSchedules.id });
    id = row!.id;
  }
  await audit({
    action: existing ? "export.schedule_updated" : "export.schedule_created",
    entityType: "export_schedule",
    entityId: id,
    actorUserId: ctx.user.id,
    actorType: "staff",
    metadata: { list: def.key, format, weekday: input.weekday, hour: input.hour, recipients: recipients.length, columns: columns.length || "all", filtered: Boolean(query), enabled: input.enabled },
  });
  return { id, created: !existing };
}

async function editableSchedule(ctx: StaffContext, id: string) {
  await assertFeature("admin.export_centre", "exports.schedules");
  const row = await getExportSchedule(ctx, id);
  if (!row) throw new ActionError("This weekly export no longer exists.", { code: "not_found" });
  if (!canEditSchedule(ctx, row)) throw forbidden();
  return row;
}

export async function setExportScheduleEnabled(ctx: StaffContext, id: string, enabled: boolean): Promise<void> {
  const row = await editableSchedule(ctx, id);
  if (row.enabled === enabled) return;
  await db.update(exportSchedules).set({ enabled, updatedByUserId: ctx.user.id }).where(eq(exportSchedules.id, id));
  await audit({ action: enabled ? "export.schedule_resumed" : "export.schedule_paused", entityType: "export_schedule", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { list: row.listKey } });
}

export async function deleteExportSchedule(ctx: StaffContext, id: string): Promise<void> {
  const row = await editableSchedule(ctx, id);
  await db.delete(exportSchedules).where(eq(exportSchedules.id, id));
  await audit({ action: "export.schedule_deleted", entityType: "export_schedule", entityId: id, actorUserId: ctx.user.id, actorType: "staff", metadata: { list: row.listKey, recipients: row.recipientUserIds.length } });
}

export type ScheduleDownload = { ok: true; href: string } | { ok: false; status: 403 | 404; message: string };

/**
 * The link in a weekly export notice: only for a recipient who still holds the list's permission, while the export
 * centre, weekly exports and the list are switched on. Leads to the list's own download, which checks again, masks
 * for this person and logs the download.
 */
export async function resolveScheduleDownload(ctx: StaffContext, id: string): Promise<ScheduleDownload> {
  const notFound = { ok: false, status: 404, message: "This weekly export no longer exists." } as const;
  const [row] = await db.select().from(exportSchedules).where(eq(exportSchedules.id, id)).limit(1);
  if (!row || !isExportListKey(row.listKey)) return notFound;
  const def = exportList(row.listKey);
  if (!(await featureOn("admin.export_centre")) || !(await featureOn("exports.schedules")) || !(await featureOn(def.feature))) return notFound;
  if (!row.recipientUserIds.includes(ctx.user.id)) return { ok: false, status: 403, message: "This weekly export is not sent to you." };
  // A list's choice can have its own switch and permission (call-back answers: site.callbacks, candidates.manage).
  const option = exportChoiceOption(def, row.query);
  if (option?.feature && !(await featureOn(option.feature))) return notFound;
  if (!staffCan(ctx, listPermission(def), def.mode) || (option?.permission && !staffCan(ctx, option.permission))) {
    return { ok: false, status: 403, message: "You do not have permission to download this list." };
  }
  return { ok: true, href: exportDownloadHref(def, { query: row.query, columns: row.columns, format: row.format }) };
}

// ---------------------------------------------------------------------------
// Weekly task
// ---------------------------------------------------------------------------

/** India date and hour now, the ISO weekday (1 = Monday) and the Monday of this week. */
export function indiaWeekMoment(now: Date): { weekday: number; hour: number; weekStart: string } {
  const { date, time } = venueNow(now);
  const day = new Date(`${date}T00:00:00Z`);
  const weekday = day.getUTCDay() === 0 ? 7 : day.getUTCDay();
  const monday = new Date(day.getTime() - (weekday - 1) * 86_400_000);
  return { weekday, hour: Number(time.slice(0, 2)), weekStart: monday.toISOString().slice(0, 10) };
}

export type WeeklyExportRun = { status: "off" | "sent"; schedules: number; recipients: number; skipped: number };

/**
 * Hourly: every enabled schedule whose weekday is today (India time) and whose hour has come, not yet sent this week,
 * sends each recipient who still holds the list's permission an email and in-app notice with the link. A run missed
 * earlier in the day is caught up later that day; the dedupe key keeps a repeated run from sending twice.
 */
export async function runWeeklyExports(now: Date = new Date()): Promise<WeeklyExportRun> {
  if (!(await isFeatureEnabled("exports.schedules"))) return { status: "off", schedules: 0, recipients: 0, skipped: 0 };
  const moment = indiaWeekMoment(now);
  const due = await db
    .select()
    .from(exportSchedules)
    .where(
      and(
        eq(exportSchedules.enabled, true),
        eq(exportSchedules.weekday, moment.weekday),
        lte(exportSchedules.hour, moment.hour),
        or(isNull(exportSchedules.lastSentWeekStart), ne(exportSchedules.lastSentWeekStart, moment.weekStart)),
      ),
    );
  let schedules = 0;
  let recipients = 0;
  let skipped = 0;
  const csvOn = await isFeatureEnabled("exports.csv");
  for (const row of due) {
    if (!isExportListKey(row.listKey)) continue;
    const def = exportList(row.listKey);
    // A list switched off pauses its schedules; they send again in a later week once it is on.
    if (!(await isFeatureEnabled(def.feature))) continue;
    // So does the own switch of its choice (call-back answers need site.callbacks); its own permission is needed too.
    const option = exportChoiceOption(def, row.query);
    if (option?.feature && !(await isFeatureEnabled(option.feature))) continue;
    for (const userId of row.recipientUserIds) {
      const staff = await loadStaffContextForUser(userId);
      if (!staff || !staffCan(staff, listPermission(def), def.mode) || (option?.permission && !staffCan(staff, option.permission))) {
        skipped += 1;
        continue;
      }
      await notify({
        event: "export.schedule_ready",
        recipients: [{ userId }],
        data: { scheduleName: row.name, listLabel: def.label, formatLabel: EXPORT_FORMAT_LABELS[row.format === "csv" && csvOn ? "csv" : "xlsx"] },
        link: exportScheduleDownloadPath(row.id),
        channels: ["email", "in_app"],
        dedupeKey: `export:${row.id}:${moment.weekStart}:${userId}`,
      });
      recipients += 1;
    }
    await db.update(exportSchedules).set({ lastSentWeekStart: moment.weekStart, lastSentAt: now }).where(eq(exportSchedules.id, row.id));
    schedules += 1;
  }
  return { status: "sent", schedules, recipients, skipped };
}
