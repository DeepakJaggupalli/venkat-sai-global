/**
 * Verify our staff (/verify-staff): the team members the public check page may confirm, and the official phone numbers,
 * email addresses and staff ID card numbers that confirm them. Layer 35 — after core (users) only.
 * Someone who can manage users (users.manage) lists a team member with their agreement and types the public name and
 * role; the page shows only those two, and only while the row is listed AND the account is still active Venkat Sai staff
 * (users.isStaff, status "active"), so people who leave stop being confirmed without anyone remembering to remove them.
 * Identifiers are never listed on the page: they only confirm an exact match. Lookups are never stored. Office numbers
 * and emails come from the contact settings (no rows here). Fake job reports go to the support desk (category
 * fraud_report), not to these tables.
 */
import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, pk, timestamps } from "./_shared";
import { users } from "./core";

/** phone = E.164; email = lower-case; staff_id = the number on the staff ID card, upper-case without spaces or hyphens. */
export const STAFF_IDENTIFIER_KINDS = ["phone", "email", "staff_id"] as const;
export type StaffIdentifierKind = (typeof STAFF_IDENTIFIER_KINDS)[number];

export const staffVerifications = pgTable(
  "staff_verifications",
  {
    id: pk(),
    /** The staff account. Users are anonymised, never deleted: account erasure deletes this row (privacy/erasure.ts). */
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Name shown on the public page, e.g. "K. Ravi Kumar" (may differ from the account name). */
    publicName: text().notNull(),
    /** Role shown on the public page, e.g. "Recruitment coordinator". */
    publicRole: text().notNull(),
    /** false = hidden by an admin; the identifiers are kept so showing the person again is one click. */
    isListed: boolean().notNull().default(true),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("staff_verifications_user_uq").on(t.userId),
    index("staff_verifications_created_by_idx").on(t.createdByUserId),
    index("staff_verifications_updated_by_idx").on(t.updatedByUserId),
    check("staff_verifications_name_chk", sql`btrim(${t.publicName}) <> '' and char_length(${t.publicName}) <= 80`),
    check("staff_verifications_role_chk", sql`btrim(${t.publicRole}) <> '' and char_length(${t.publicRole}) <= 80`),
  ],
);

/** Official contacts that confirm a listed team member on the public check page (exact match only). */
export const staffVerificationIdentifiers = pgTable(
  "staff_verification_identifiers",
  {
    id: pk(),
    /** FK named below: the generated name would exceed PostgreSQL's 63-character identifier limit. */
    verificationId: uuid().notNull(),
    kind: text({ enum: STAFF_IDENTIFIER_KINDS }).notNull(),
    /** Canonical form (see STAFF_IDENTIFIER_KINDS); the public check compares exact values. */
    value: text().notNull(),
    ...createdAtOnly,
  },
  (t) => [
    // One identifier confirms one person only (hidden rows included), so an answer is never ambiguous; also the lookup index.
    uniqueIndex("staff_verification_identifiers_value_uq").on(t.kind, t.value),
    index("staff_verification_identifiers_verification_idx").on(t.verificationId),
    foreignKey({ name: "staff_verification_identifiers_verification_fk", columns: [t.verificationId], foreignColumns: [staffVerifications.id] }).onDelete("cascade"),
    check(
      "staff_verification_identifiers_value_chk",
      sql`(${t.kind} = 'phone' and ${t.value} ~ '^[+][1-9][0-9]{7,14}$') or (${t.kind} = 'email' and ${t.value} = lower(${t.value}) and ${t.value} ~ '^[^@[:space:]]+@[^@[:space:]]+$' and char_length(${t.value}) <= 254) or (${t.kind} = 'staff_id' and ${t.value} ~ '^[0-9A-Z]{4,20}$')`,
    ),
  ],
);
