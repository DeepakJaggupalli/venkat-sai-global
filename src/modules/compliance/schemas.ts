/**
 * Compliance tracker forms and filters (client-safe zod). Dates stay YYYY-MM-DD strings (date columns in string mode);
 * an empty field clears the column on edit. Length limits mirror the CHECK constraints, which stay the safety net.
 * Amounts stay decimal strings here; the service converts them with the currency's decimals.
 */
import { z } from "zod";

import { COMPLIANCE_ITEM_KINDS, COMPLIANCE_REPEATS, EMIGRATE_PERMISSION_STATUSES } from "@/db/schema/compliance";
import { f, isCalendarDay } from "@/lib/validation";
import { decimalAmount } from "@/modules/commercial/schemas";

import { COMPLIANCE_LIMITS, EMIGRATE_LIMITS } from "./labels";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional());
const maxText = (max: number) => z.string().trim().max(max, `Use up to ${max} characters`);

// Years 2000 to 2099 only, so a mistyped year never reaches the date columns.
const isoDay = (message = "Enter a valid date") =>
  z
    .string({ error: message })
    .trim()
    .regex(/^20\d{2}-\d{2}-\d{2}$/, message)
    .refine(isCalendarDay, message);

const httpsUrl = z
  .string()
  .trim()
  .max(COMPLIANCE_LIMITS.url, `Use up to ${COMPLIANCE_LIMITS.url} characters`)
  .refine((v) => {
    try {
      return new URL(v).protocol === "https:" && v.startsWith("https://");
    } catch {
      return false;
    }
  }, "Enter the full address of the official page, starting with https://");

export const complianceItemSaveSchema = z
  .object({
    id: optional(f.uuid()),
    kind: f.enumOf(COMPLIANCE_ITEM_KINDS, "Choose what this date is for"),
    title: z.string({ error: "Write what is due" }).trim().min(1, "Write what is due").max(COMPLIANCE_LIMITS.title, `Use up to ${COMPLIANCE_LIMITS.title} characters`),
    reference: optional(maxText(COMPLIANCE_LIMITS.reference)),
    authority: optional(maxText(COMPLIANCE_LIMITS.authority)),
    dueOn: isoDay("Enter the date"),
    remindDaysBefore: f.optionalInt({ min: 0, max: COMPLIANCE_LIMITS.remindDays }),
    repeat: f.enumOf(COMPLIANCE_REPEATS, "Choose how often it repeats"),
    amount: optional(decimalAmount("Amount")),
    currency: optional(f.currencyCode()),
    officialUrl: optional(httpsUrl),
    ownerUserId: optional(f.uuid()),
    notes: optional(maxText(COMPLIANCE_LIMITS.notes)),
    fileId: optional(f.uuid()),
  })
  .superRefine((v, ctx) => {
    if (v.amount && !v.currency) ctx.addIssue({ code: "custom", path: ["currency"], message: "Choose the currency of the amount" });
    if (v.currency && !v.amount) ctx.addIssue({ code: "custom", path: ["amount"], message: "Enter the amount, or clear the currency" });
  });
export type ComplianceItemSaveInput = z.output<typeof complianceItemSaveSchema>;

export const complianceItemDoneSchema = z.object({ id: f.uuid(), doneOn: isoDay("Enter the date it was done") });
export type ComplianceItemDoneInput = z.output<typeof complianceItemDoneSchema>;

export const complianceItemIdSchema = z.object({ id: f.uuid() });

export const emigratePermissionSaveSchema = z
  .object({
    id: optional(f.uuid()),
    requirementId: f.uuid(),
    demandReference: z.string({ error: "Enter the demand reference" }).trim().min(1, "Enter the demand reference").max(EMIGRATE_LIMITS.reference, `Use up to ${EMIGRATE_LIMITS.reference} characters`),
    permissionNumber: optional(maxText(EMIGRATE_LIMITS.reference)),
    status: f.enumOf(EMIGRATE_PERMISSION_STATUSES, "Choose the status"),
    appliedOn: optional(isoDay()),
    approvedOn: optional(isoDay()),
    validUntil: optional(isoDay()),
    approvedWorkers: f.optionalInt({ min: 1, max: EMIGRATE_LIMITS.workers }),
    employerPaperId: optional(f.uuid()),
    fileId: optional(f.uuid()),
    notes: optional(maxText(EMIGRATE_LIMITS.notes)),
  })
  .superRefine((v, ctx) => {
    if (v.approvedOn && v.appliedOn && v.approvedOn < v.appliedOn) ctx.addIssue({ code: "custom", path: ["approvedOn"], message: "The approval date cannot be before the date applied" });
    if (v.validUntil && v.approvedOn && v.validUntil < v.approvedOn) ctx.addIssue({ code: "custom", path: ["validUntil"], message: "The validity cannot end before the approval date" });
  });
export type EmigratePermissionSaveInput = z.output<typeof emigratePermissionSaveSchema>;

export const emigratePermissionIdSchema = z.object({ id: f.uuid() });

export const COMPLIANCE_TABS = ["upcoming", "overdue", "done"] as const;
export type ComplianceTab = (typeof COMPLIANCE_TABS)[number];
export const complianceTabSchema = z.enum(COMPLIANCE_TABS).catch("upcoming");

export const PERMISSION_FILTERS = ["active", "ending_soon", "expired", "closed", "all"] as const;
export type PermissionFilter = (typeof PERMISSION_FILTERS)[number];
export const permissionFilterSchema = z.enum(PERMISSION_FILTERS).catch("active");
