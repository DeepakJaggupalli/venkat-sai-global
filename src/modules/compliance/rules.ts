/**
 * Pure compliance rules (no I/O; client-safe). Dates are ISO days (YYYY-MM-DD) in the business time zone; "today"
 * always comes from the caller. Nothing here knows a legal deadline: every date is one the owner typed.
 */
import type { ComplianceItemKind, ComplianceRepeat, EmigratePermissionStatus } from "@/db/schema/compliance";

import { COMPLIANCE_KIND_LABELS, type ComplianceTone } from "./labels";

/** Whole days from one ISO day to another (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function shiftDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Months later on the same day, or the last day of a shorter month (31 Jan + 1 month = 28 or 29 Feb). */
export function shiftMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = index - year * 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

const REPEAT_MONTHS = { monthly: 1, quarterly: 3, yearly: 12 } as const satisfies Record<Exclude<ComplianceRepeat, "none">, number>;

/** The date of the next item a repeating item makes when marked done (null when it does not repeat). */
export function nextDueOn(dueOn: string, repeat: ComplianceRepeat): string | null {
  return repeat === "none" ? null : shiftMonths(dueOn, REPEAT_MONTHS[repeat]);
}

export type DueState = "ok" | "soon" | "overdue";
export type DueInfo = { state: DueState; daysLeft: number };

/** Overdue once the date has passed; soon from `remindDays` before it up to the day itself. */
export function dueState(dueOn: string, today: string, remindDays: number): DueInfo {
  const daysLeft = daysBetween(today, dueOn);
  if (daysLeft < 0) return { state: "overdue", daysLeft };
  return { state: daysLeft <= remindDays ? "soon" : "ok", daysLeft };
}

const dayWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export function dueBadge(info: DueInfo): { tone: ComplianceTone; label: string } {
  if (info.state === "overdue") return { tone: "danger", label: `Overdue by ${dayWord(-info.daysLeft)}` };
  if (info.daysLeft === 0) return { tone: "warning", label: "Due today" };
  if (info.state === "soon") return { tone: "warning", label: `Due in ${dayWord(info.daysLeft)}` };
  return { tone: "neutral", label: `In ${dayWord(info.daysLeft)}` };
}

/** The item's own reminder days, else the setting. */
export function remindDaysFor(item: { remindDaysBefore: number | null }, fallback: number): number {
  return item.remindDaysBefore ?? fallback;
}

/** "GST: GSTR-3B for November". */
export function complianceName(kind: ComplianceItemKind, title: string): string {
  return `${COMPLIANCE_KIND_LABELS[kind]}: ${title}`;
}

export type PermissionValidity = "waiting" | "valid" | "ending_soon" | "expired" | "no_date" | "closed";

/** Validity of a permission today: only an approved one can be valid; "expired" is derived from validUntil. */
export function permissionValidity(p: { status: EmigratePermissionStatus; validUntil: string | null }, today: string, warningDays: number): { state: PermissionValidity; daysLeft: number | null } {
  if (p.status === "applied") return { state: "waiting", daysLeft: null };
  if (p.status !== "approved") return { state: "closed", daysLeft: null };
  if (!p.validUntil) return { state: "no_date", daysLeft: null };
  const daysLeft = daysBetween(today, p.validUntil);
  if (daysLeft < 0) return { state: "expired", daysLeft };
  return { state: daysLeft <= warningDays ? "ending_soon" : "valid", daysLeft };
}

export function validityBadge(v: { state: PermissionValidity; daysLeft: number | null }): { tone: ComplianceTone; label: string } {
  switch (v.state) {
    case "expired":
      return { tone: "danger", label: "Validity ended" };
    case "ending_soon":
      return { tone: "warning", label: v.daysLeft ? `Ends in ${dayWord(v.daysLeft)}` : "Ends today" };
    case "valid":
      return { tone: "success", label: "Valid" };
    case "no_date":
      return { tone: "info", label: "Validity date not recorded" };
    case "waiting":
      return { tone: "info", label: "Waiting for approval" };
    default:
      return { tone: "neutral", label: "Not in use" };
  }
}

export type ClearedSummary = { cleared: number; approved: number; remaining: number | null; over: boolean };

/**
 * Workers cleared on the requirement against the workers its approved permissions allow (approved = sum of the
 * approved permissions still valid or without a date; null when none records a number).
 */
export function clearedSummary(cleared: number, permissions: readonly { status: EmigratePermissionStatus; approvedWorkers: number | null; validity: { state: PermissionValidity } }[]): ClearedSummary {
  const counted = permissions.filter((p) => p.status === "approved" && p.validity.state !== "expired" && p.approvedWorkers != null);
  const approved = counted.reduce((sum, p) => sum + (p.approvedWorkers ?? 0), 0);
  if (!counted.length) return { cleared, approved: 0, remaining: null, over: false };
  return { cleared, approved, remaining: Math.max(approved - cleared, 0), over: cleared > approved };
}

/** "3 of 10 cleared" or "3 cleared" when no approved number is recorded. */
export function clearedLabel(s: ClearedSummary): string {
  return s.remaining == null ? `${s.cleared} cleared` : `${s.cleared} of ${s.approved} cleared`;
}

/** One line of the compliance digest: kind, title, reference and date only (never notes, amounts or files). */
export function complianceAlertLine(a: { kind: ComplianceItemKind; title: string; reference: string | null; dueOn: string; daysLeft: number }): string {
  const name = `${complianceName(a.kind, a.title)}${a.reference ? ` (ref ${a.reference})` : ""}`;
  if (a.daysLeft < 0) return `${name}: was due on ${a.dueOn} (overdue by ${dayWord(-a.daysLeft)})`;
  return `${name}: due on ${a.dueOn} (${a.daysLeft === 0 ? "today" : `in ${dayWord(a.daysLeft)}`})`;
}

/** One line of the eMigrate digest: requirement code, demand reference and the date only. */
export function permissionAlertLine(a: { requirementCode: string; demandReference: string; permissionNumber: string | null; validUntil: string; daysLeft: number }): string {
  const ref = `demand ${a.demandReference}${a.permissionNumber ? `, permission ${a.permissionNumber}` : ""}`;
  return `${a.requirementCode} (${ref}): valid until ${a.validUntil} (${a.daysLeft <= 0 ? "ends today" : `${dayWord(a.daysLeft)} left`})`;
}
