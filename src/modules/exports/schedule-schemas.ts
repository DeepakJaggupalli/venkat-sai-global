import { z } from "zod";

import { EXPORT_FORMATS, EXPORT_SCHEDULE_COLUMNS_MAX, EXPORT_SCHEDULE_NAME_MAX, EXPORT_SCHEDULE_RECIPIENTS_MAX } from "@/db/schema/export-schedules";
import { f } from "@/lib/validation";

import { EXPORT_LIST_KEYS } from "./centre";

/** Weekly export forms (client-safe). Recipients, columns and the saved filter are checked again by the service. */

export const EXPORT_WEEKDAY_LABELS: Record<number, string> = { 1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday", 6: "Saturday", 7: "Sunday" };

/** "08:00" for 8 (India time). */
export function exportHourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

/** The filter choice of a schedule: "" = all rows, "keep" = the filter it has now, else the id of a saved filter. */
export const KEEP_FILTER = "keep";

export const exportScheduleSchema = z.object({
  id: f.optionalUuid(),
  listKey: f.enumOf(EXPORT_LIST_KEYS, "Choose a list"),
  name: f.text({ label: "Name", min: 1, max: EXPORT_SCHEDULE_NAME_MAX }),
  columns: f.stringArray().pipe(z.array(z.string().max(60)).max(EXPORT_SCHEDULE_COLUMNS_MAX, "Too many columns")),
  filter: z.string().trim().max(80).optional(),
  format: f.enumOf(EXPORT_FORMATS, "Choose Excel or CSV").default("xlsx"),
  weekday: f.int({ min: 1, max: 7 }),
  hour: f.int({ min: 0, max: 23 }),
  recipients: f.uuidArray().pipe(z.array(z.uuid()).min(1, "Choose at least one person").max(EXPORT_SCHEDULE_RECIPIENTS_MAX, `Choose at most ${EXPORT_SCHEDULE_RECIPIENTS_MAX} people`)),
  enabled: f.bool(),
});
export type ExportScheduleInput = z.output<typeof exportScheduleSchema>;

export const exportScheduleIdSchema = z.object({ id: f.uuid() });
export const exportScheduleToggleSchema = z.object({ id: f.uuid(), enabled: z.boolean() });
