import { z } from "zod";

import type { OfficeWeeklyHoursSetting } from "@/config/settings";
import { OFFICE_HOLIDAY_KINDS, OFFICE_HOLIDAY_NAME_MAX, OFFICE_HOLIDAY_NOTE_MAX, OFFICE_TIME_RE } from "@/db/schema/office-hours";
import { f, isCalendarDay } from "@/lib/validation";

import { WEEKDAYS, type Weekday } from "./rules";

/** Forms of /admin/settings/office-hours (client-safe). Times are "HH:MM", 24-hour, office time. */

const optionalTime = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || undefined);

const weeklyShape = Object.fromEntries(
  WEEKDAYS.flatMap((d) => [
    [`${d}_closed`, f.bool()],
    [`${d}_open`, optionalTime],
    [`${d}_close`, optionalTime],
  ]),
) as Record<`${Weekday}_closed`, ReturnType<typeof f.bool>> & Record<`${Weekday}_open` | `${Weekday}_close`, typeof optionalTime>;

/** One row per weekday: Closed, or an opening and a closing time (opening first). Output: the setting value. */
export const weeklyHoursSchema = z
  .object(weeklyShape)
  .superRefine((input, ctx) => {
    for (const d of WEEKDAYS) {
      if (input[`${d}_closed`]) continue;
      const open = input[`${d}_open`];
      const close = input[`${d}_close`];
      if (!open || !OFFICE_TIME_RE.test(open)) ctx.addIssue({ code: "custom", path: [`${d}_open`], message: open ? "Enter a time like 09:30" : "Enter the opening time, or tick Closed" });
      if (!close || !OFFICE_TIME_RE.test(close)) ctx.addIssue({ code: "custom", path: [`${d}_close`], message: close ? "Enter a time like 18:00" : "Enter the closing time, or tick Closed" });
      if (open && close && OFFICE_TIME_RE.test(open) && OFFICE_TIME_RE.test(close) && open >= close) {
        ctx.addIssue({ code: "custom", path: [`${d}_close`], message: "Closing time must be after the opening time" });
      }
    }
  })
  .transform(
    (input): OfficeWeeklyHoursSetting =>
      Object.fromEntries(WEEKDAYS.map((d) => [d, input[`${d}_closed`] ? null : { open: input[`${d}_open`]!, close: input[`${d}_close`]! }])) as OfficeWeeklyHoursSetting,
  );

export type WeeklyHoursInput = z.output<typeof weeklyHoursSchema>;

/** A closed day or a day with special hours. Closed days keep no times (the database check). */
export const holidaySchema = z
  .object({
    id: f.optionalUuid(),
    day: z.string({ error: "Choose the date" }).regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date").refine(isCalendarDay, "Choose a real date"),
    name: f.text({ min: 1, max: OFFICE_HOLIDAY_NAME_MAX, label: "Name" }),
    kind: f.enumOf(OFFICE_HOLIDAY_KINDS),
    opensAt: optionalTime,
    closesAt: optionalTime,
    note: f.optionalText(OFFICE_HOLIDAY_NOTE_MAX).transform((v) => v || null),
  })
  .superRefine((input, ctx) => {
    if (input.kind !== "special_hours") return;
    if (!input.opensAt || !OFFICE_TIME_RE.test(input.opensAt)) ctx.addIssue({ code: "custom", path: ["opensAt"], message: "Enter the opening time, like 10:00" });
    if (!input.closesAt || !OFFICE_TIME_RE.test(input.closesAt)) ctx.addIssue({ code: "custom", path: ["closesAt"], message: "Enter the closing time, like 14:00" });
    if (input.opensAt && input.closesAt && input.opensAt >= input.closesAt) ctx.addIssue({ code: "custom", path: ["closesAt"], message: "Closing time must be after the opening time" });
  })
  .transform((input) => ({
    ...input,
    opensAt: input.kind === "special_hours" ? (input.opensAt ?? null) : null,
    closesAt: input.kind === "special_hours" ? (input.closesAt ?? null) : null,
  }));

export type HolidayInput = z.output<typeof holidaySchema>;

export const holidayIdSchema = z.object({ id: f.uuid() });
