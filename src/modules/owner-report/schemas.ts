/**
 * Owner weekly report: paths, permission, task name and the email settings form schema (client-safe).
 */
import { z } from "zod";

import type { PlatformPermission } from "@/config/permissions";
import { f } from "@/lib/validation";

export const OWNER_REPORT_PATH = "/admin/reports/weekly";
export const OWNER_REPORT_PDF_PATH = `${OWNER_REPORT_PATH}/pdf`;
export const OWNER_REPORT_EMAIL_PATH = `${OWNER_REPORT_PATH}/email`;
/** Same as the Owner overview: the report is a business summary, and each section also needs its own list's permission. */
export const OWNER_REPORT_PERMISSION = "dashboard.view" satisfies PlatformPermission;
/** Changing who gets the Monday email. */
export const OWNER_REPORT_SETTINGS_PERMISSION = "settings.manage" satisfies PlatformPermission;
export const OWNER_REPORT_EMAIL_TASK = "owner_report.weekly_email";
/** At most this many people get the Monday email. */
export const MAX_EMAIL_RECIPIENTS = 20;

export const OWNER_REPORT_AUDIT = {
  emailSettingsChanged: "owner_report.email_settings_changed",
  pdfDownloaded: "owner_report.pdf_downloaded",
} as const;

/** The email page form: the switch and the people (each id once, at most 20; at least one while the email is on). */
export const emailSettingsSchema = z
  .object({
    enabled: f.bool(),
    userIds: f
      .uuidArray()
      .transform((ids) => [...new Set(ids)])
      .refine((ids) => ids.length <= MAX_EMAIL_RECIPIENTS, { message: `Choose at most ${MAX_EMAIL_RECIPIENTS} people` }),
  })
  .superRefine((input, ctx) => {
    if (input.enabled && !input.userIds.length) ctx.addIssue({ code: "custom", path: ["userIds"], message: "Choose at least one person, or switch the email off" });
  });
export type EmailSettingsInput = z.infer<typeof emailSettingsSchema>;
