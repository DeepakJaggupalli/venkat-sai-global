/**
 * Employer watch list zod schemas (client-safe: Command Centre forms, Server Actions and the /new page query).
 */
import { z } from "zod";

import { f } from "@/lib/validation";

import { WATCH_DETAILS_MAX, WATCH_LEVELS, WATCH_REASON_TEXT_MAX, WATCH_REASONS, WATCH_SOURCES, WATCH_SUBJECT_KINDS, WATCH_TABS } from "./constants";

const employerId = () => z.uuid({ error: "Choose an employer" });

export const addFlagSchema = z.object({
  organizationId: employerId(),
  level: f.enumOf(WATCH_LEVELS, "Choose Watch or Do not send"),
  reason: f.enumOf(WATCH_REASONS, "Choose a reason"),
  details: f.text({ max: WATCH_DETAILS_MAX, label: "What happened" }),
  source: f.enumOf(WATCH_SOURCES).default("staff"),
  cvSubmissionId: f.optionalUuid(),
});
export type AddFlagInput = z.input<typeof addFlagSchema>;

export const clearFlagSchema = z.object({
  flagId: f.uuid(),
  reason: f.text({ max: WATCH_REASON_TEXT_MAX, label: "Reason" }),
  /** Clearing a Do not send flag can keep the employer on Watch (a new Watch flag with the same facts). */
  keepOnWatch: f.bool().default(false),
});
export type ClearFlagInput = z.input<typeof clearFlagSchema>;

export const allowSchema = z.object({
  organizationId: employerId(),
  subject: f.enumOf(WATCH_SUBJECT_KINDS),
  subjectId: f.uuid(),
  reason: f.text({ max: WATCH_REASON_TEXT_MAX, label: "Reason" }),
});
export type AllowInput = z.input<typeof allowSchema>;

export const removeAllowanceSchema = z.object({
  organizationId: f.uuid(),
  subject: f.enumOf(WATCH_SUBJECT_KINDS),
  subjectId: f.uuid(),
});
export type RemoveAllowanceInput = z.input<typeof removeAllowanceSchema>;

/** Query of /admin/employer-watch/new (the URL contract other features link with): invalid values are ignored. */
export const newFlagQuerySchema = z.object({
  organizationId: z.uuid().optional().catch(undefined),
  cv: z.uuid().optional().catch(undefined),
  source: z.enum(WATCH_SOURCES).optional().catch(undefined),
  reason: z.enum(WATCH_REASONS).optional().catch(undefined),
});

/** ?tab= of the list page; an unknown value falls back to the page default (defaultWatchTab). */
export const watchTabSchema = z.enum(WATCH_TABS).optional().catch(undefined);
