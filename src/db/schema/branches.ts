/**
 * Branches: the office's locations (ops.branches). Layer 62, but it imports core (users) only, so the earlier
 * booking_slots, walkin_queue_days and cv_submissions tables may point at it (nullable branch_id, set null on delete).
 *
 * Staff add each office (name, short code, address, phone, map link) on /admin/branches; one branch can be the main
 * office. A staff member belongs to at most one branch (branch_members). Test and training dates, token queue days
 * and CVs may carry a branch (ops.branch_records); lists filter by it (ops.branch_filters) and the contact page lists
 * the branches marked for it (site.branch_contact). Branches are closed, never deleted, so old records keep their
 * branch. Office details are public business text, never personal data. Nothing is seeded.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, smallint, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { users } from "./core";

/** active = in use · closed = kept for old records, not offered for new ones and not shown on the contact page. */
export const BRANCH_STATUSES = ["active", "closed"] as const;
export type BranchStatus = (typeof BRANCH_STATUSES)[number];

/** Records that can carry a branch (labels in src/modules/branches). */
export const BRANCH_RECORD_KINDS = ["booking_slot", "queue_day", "cv_submission"] as const;
export type BranchRecordKind = (typeof BRANCH_RECORD_KINDS)[number];

/** Short code shown in lists and filters ("VSKP", "KKD2"): 2 to 8 capital letters or digits. */
export const BRANCH_CODE_RE = /^[A-Z0-9]{2,8}$/;
export const BRANCH_NAME_MAX = 80;
export const BRANCH_CITY_MAX = 80;
export const BRANCH_ADDRESS_MAX = 300;
export const BRANCH_MAP_URL_MAX = 500;
export const BRANCH_NOTES_MAX = 500;
export const BRANCH_SORT_MAX = 999;

export const branches = pgTable(
  "branches",
  {
    id: pk(),
    code: text().notNull(),
    name: text().notNull(),
    city: text(),
    /** Full postal address as it should appear on the contact page and as a booking venue. */
    address: text().notNull(),
    /** E.164 phone and WhatsApp numbers of this office (optional; the main contact numbers are used when blank). */
    phoneE164: text(),
    whatsappE164: text(),
    /** Lower-cased office email (optional). */
    email: text(),
    /** Google Maps link of the office (https only). */
    mapUrl: text(),
    /** The head office (at most one). */
    isMain: boolean().notNull().default(false),
    /** Listed on /contact while site.branch_contact is on and the branch is active. */
    showOnContact: boolean().notNull().default(true),
    sortOrder: smallint().notNull().default(0),
    status: text({ enum: BRANCH_STATUSES }).notNull().default("active"),
    /** Staff-only note (never shown on the website). */
    notes: text(),
    closedAt: tstz(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("branches_code_uq").on(t.code),
    uniqueIndex("branches_main_uq").on(t.isMain).where(sql`${t.isMain}`),
    index("branches_status_idx").on(t.status, t.sortOrder),
    index("branches_created_by_idx").on(t.createdByUserId),
    index("branches_updated_by_idx").on(t.updatedByUserId),
    check("branches_code_chk", sql`${t.code} ~ '^[A-Z0-9]{2,8}$'`),
    check("branches_name_chk", sql`btrim(${t.name}) <> '' and char_length(${t.name}) <= 80`),
    check("branches_city_chk", sql`${t.city} is null or char_length(${t.city}) <= 80`),
    check("branches_address_chk", sql`btrim(${t.address}) <> '' and char_length(${t.address}) <= 300`),
    check("branches_phone_chk", sql`${t.phoneE164} is null or ${t.phoneE164} ~ '^[+][1-9][0-9]{6,14}$'`),
    check("branches_whatsapp_chk", sql`${t.whatsappE164} is null or ${t.whatsappE164} ~ '^[+][1-9][0-9]{6,14}$'`),
    check("branches_email_chk", sql`${t.email} is null or (char_length(${t.email}) <= 254 and ${t.email} = lower(${t.email}))`),
    check("branches_map_url_chk", sql`${t.mapUrl} is null or (${t.mapUrl} ~ '^https://' and char_length(${t.mapUrl}) <= 500)`),
    check("branches_notes_chk", sql`${t.notes} is null or char_length(${t.notes}) <= 500`),
    check("branches_sort_chk", sql`${t.sortOrder} between 0 and 999`),
    check("branches_closed_chk", sql`(${t.status} = 'closed') = (${t.closedAt} is not null)`),
    check("branches_main_active_chk", sql`not (${t.isMain} and ${t.status} = 'closed')`),
  ],
);

/** The branch a staff member works at (one per staff member; removing the row = no branch). Deleted with the user. */
export const branchMembers = pgTable(
  "branch_members",
  {
    userId: uuid()
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    branchId: uuid()
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    assignedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index("branch_members_branch_idx").on(t.branchId), index("branch_members_assigned_by_idx").on(t.assignedByUserId)],
);

export type BranchRow = typeof branches.$inferSelect;
export type BranchMemberRow = typeof branchMembers.$inferSelect;
