import "server-only";

import { and, asc, count, eq, inArray, or, type SQL } from "drizzle-orm";

import { listStaffOptions, userNames } from "@/components/admin/queries";
import { resolveContact, type ResolvedContact } from "@/components/public/contact-links";
import { getSiteSettings } from "@/components/public/site-data";
import type { SelectOption } from "@/components/shared/types";
import { db } from "@/db";
import { staffVerificationIdentifiers, staffVerifications, supportTickets, users } from "@/db/schema";
import { STAFF_IDENTIFIER_KINDS, type StaffIdentifierKind } from "@/db/schema/staff-verifications";
import { ActionError } from "@/lib/actions";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { OPEN_TICKET_STATUSES } from "@/modules/operations/constants";
import { getSetting } from "@/modules/settings";

import type { StaffCheckCandidate } from "./rules";
import type { StaffVerificationDetail, StaffVerificationListItem, StaffVerificationState } from "./types";

/**
 * Reads of "Verify our staff". The public matchers return only what the page may show. The Command Centre reads
 * need users.view; the fake job report count needs support.view.
 */

export const REPORT_KEEP_DAYS = { default: 365, min: 90, max: 1095 } as const;

/** staff_check.report_keep_days, or the default when the stored value is outside 90 to 1095. */
export async function reportKeepDays(): Promise<number> {
  const value = Number(await getSetting("staff_check.report_keep_days").catch(() => REPORT_KEEP_DAYS.default));
  return Number.isInteger(value) && value >= REPORT_KEEP_DAYS.min && value <= REPORT_KEEP_DAYS.max ? value : REPORT_KEEP_DAYS.default;
}

/** Office numbers and emails exactly as the public site shows them (CMS site settings over src/config/contact.ts). */
export async function officeContacts(): Promise<ResolvedContact> {
  return resolveContact((await getSiteSettings())?.contact);
}

function assertCanView(ctx: StaffContext): void {
  if (!staffCan(ctx, "users.view")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

function exactMatch(candidates: readonly StaffCheckCandidate[]): SQL | undefined {
  return or(...candidates.map((c) => and(eq(staffVerificationIdentifiers.kind, c.kind), eq(staffVerificationIdentifiers.value, c.value))));
}

const IS_ACTIVE_STAFF = and(eq(users.isStaff, true), eq(users.status, "active"));

export type IdentifierOwner = { identifier: StaffIdentifierKind; publicName: string; publicRole: string; confirmedPublicly: boolean };

/**
 * The listed team member one of the candidates belongs to, whether or not the public check confirms them (hidden
 * entries and former staff included): for the staff-only note on a fake job report.
 */
export async function findIdentifierOwner(candidates: readonly StaffCheckCandidate[]): Promise<IdentifierOwner | null> {
  if (!candidates.length) return null;
  const [row] = await db
    .select({
      identifier: staffVerificationIdentifiers.kind,
      publicName: staffVerifications.publicName,
      publicRole: staffVerifications.publicRole,
      isListed: staffVerifications.isListed,
      isStaff: users.isStaff,
      status: users.status,
    })
    .from(staffVerificationIdentifiers)
    .innerJoin(staffVerifications, eq(staffVerifications.id, staffVerificationIdentifiers.verificationId))
    .innerJoin(users, eq(users.id, staffVerifications.userId))
    .where(exactMatch(candidates))
    .limit(1);
  if (!row) return null;
  return { identifier: row.identifier, publicName: row.publicName, publicRole: row.publicRole, confirmedPublicly: row.isListed && row.isStaff && row.status === "active" };
}

/** The listed, active team member an exact candidate confirms; null in every other case. */
export async function findConfirmingStaff(candidates: readonly StaffCheckCandidate[]): Promise<{ publicName: string; publicRole: string; kind: StaffIdentifierKind } | null> {
  if (!candidates.length) return null;
  const [row] = await db
    .select({ publicName: staffVerifications.publicName, publicRole: staffVerifications.publicRole, kind: staffVerificationIdentifiers.kind })
    .from(staffVerificationIdentifiers)
    .innerJoin(staffVerifications, eq(staffVerifications.id, staffVerificationIdentifiers.verificationId))
    .innerJoin(users, eq(users.id, staffVerifications.userId))
    .where(and(exactMatch(candidates), eq(staffVerifications.isListed, true), IS_ACTIVE_STAFF))
    .limit(1);
  return row ?? null;
}

function stateOf(isListed: boolean, user: { isStaff: boolean; status: string }): StaffVerificationState {
  if (!user.isStaff || user.status !== "active") return "not_active";
  return isListed ? "shown" : "hidden";
}

const EMPTY_COUNTS = (): Record<StaffIdentifierKind, number> => ({ phone: 0, email: 0, staff_id: 0 });

/** Every listed team member (users.view), by public name. */
export async function listStaffVerifications(ctx: StaffContext): Promise<StaffVerificationListItem[]> {
  assertCanView(ctx);
  const rows = await db
    .select({
      id: staffVerifications.id,
      userId: staffVerifications.userId,
      publicName: staffVerifications.publicName,
      publicRole: staffVerifications.publicRole,
      isListed: staffVerifications.isListed,
      updatedAt: staffVerifications.updatedAt,
      accountName: users.displayName,
      isStaff: users.isStaff,
      status: users.status,
    })
    .from(staffVerifications)
    .innerJoin(users, eq(users.id, staffVerifications.userId))
    .orderBy(asc(staffVerifications.publicName));
  if (!rows.length) return [];
  const tallies = await db
    .select({ verificationId: staffVerificationIdentifiers.verificationId, kind: staffVerificationIdentifiers.kind, n: count() })
    .from(staffVerificationIdentifiers)
    .where(inArray(staffVerificationIdentifiers.verificationId, rows.map((r) => r.id)))
    .groupBy(staffVerificationIdentifiers.verificationId, staffVerificationIdentifiers.kind);
  const counts = new Map<string, Record<StaffIdentifierKind, number>>();
  for (const t of tallies) {
    const entry = counts.get(t.verificationId) ?? EMPTY_COUNTS();
    entry[t.kind] = Number(t.n);
    counts.set(t.verificationId, entry);
  }
  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    publicName: r.publicName,
    publicRole: r.publicRole,
    accountName: r.accountName,
    state: stateOf(r.isListed, r),
    counts: counts.get(r.id) ?? EMPTY_COUNTS(),
    updatedAt: r.updatedAt,
  }));
}

/** One listed team member with their official contacts (users.view); null when the id is unknown. */
export async function getStaffVerification(ctx: StaffContext, id: string): Promise<StaffVerificationDetail | null> {
  assertCanView(ctx);
  const [row] = await db
    .select({ v: staffVerifications, accountName: users.displayName, isStaff: users.isStaff, status: users.status })
    .from(staffVerifications)
    .innerJoin(users, eq(users.id, staffVerifications.userId))
    .where(eq(staffVerifications.id, id))
    .limit(1);
  if (!row) return null;
  const [values, names] = await Promise.all([
    db
      .select({ kind: staffVerificationIdentifiers.kind, value: staffVerificationIdentifiers.value })
      .from(staffVerificationIdentifiers)
      .where(eq(staffVerificationIdentifiers.verificationId, id))
      .orderBy(asc(staffVerificationIdentifiers.createdAt), asc(staffVerificationIdentifiers.value)),
    userNames([row.v.createdByUserId, row.v.updatedByUserId]),
  ]);
  const identifiers = Object.fromEntries(STAFF_IDENTIFIER_KINDS.map((k) => [k, [] as string[]])) as Record<StaffIdentifierKind, string[]>;
  for (const v of values) identifiers[v.kind].push(v.value);
  return {
    id: row.v.id,
    userId: row.v.userId,
    publicName: row.v.publicName,
    publicRole: row.v.publicRole,
    isListed: row.v.isListed,
    accountName: row.accountName,
    state: stateOf(row.v.isListed, row),
    identifiers,
    createdAt: row.v.createdAt,
    updatedAt: row.v.updatedAt,
    createdByName: row.v.createdByUserId ? (names.get(row.v.createdByUserId) ?? null) : null,
    updatedByName: row.v.updatedByUserId ? (names.get(row.v.updatedByUserId) ?? null) : null,
  };
}

/** Active staff accounts that are not listed yet (users.manage: the "Add team member" picker). */
export async function staffUserOptions(ctx: StaffContext): Promise<SelectOption[]> {
  if (!staffCan(ctx, "users.manage")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const [options, listed] = await Promise.all([listStaffOptions(), db.select({ userId: staffVerifications.userId }).from(staffVerifications)]);
  const taken = new Set(listed.map((r) => r.userId));
  return options.filter((o) => !taken.has(o.value));
}

/** Open fake job reports on the support desk (support.view), or null for staff who cannot see the desk. */
export async function countOpenFraudReports(ctx: StaffContext): Promise<number | null> {
  if (!staffCan(ctx, "support.view")) return null;
  const [row] = await db
    .select({ n: count() })
    .from(supportTickets)
    .where(and(eq(supportTickets.category, "fraud_report"), inArray(supportTickets.status, [...OPEN_TICKET_STATUSES])));
  return Number(row?.n ?? 0);
}
