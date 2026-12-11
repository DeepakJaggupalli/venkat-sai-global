/**
 * Sourcing partner trust (ops.partner_trust). Layer 42 — after core (users, organizations) only.
 *
 * 1. partner_check_entries / partner_check_identifiers: the recruitment partners (organizations of type
 *    "recruitment_partner") the public check on /verify-staff may confirm, with the official phone numbers, email
 *    addresses and partner ID card numbers that confirm them. Same rules as staff_verifications: someone who can manage
 *    partners (partners.manage) lists a partner with its agreement and types the public name and area; the page shows
 *    only those two, and only while the entry is listed AND the organisation is still a verified, non-deleted
 *    recruitment partner (and ops.partner_trust is on), so suspended or lapsed partners stop being confirmed without
 *    anyone remembering to hide them. Identifiers are never listed publicly: they only confirm an exact match. Lookups
 *    are never stored. An identifier may not also confirm a staff member (staff_verification_identifiers): both
 *    services check this, not SQL.
 * 2. partner_conduct_acceptances: each partner member who submits candidates accepts the code of conduct (candidates
 *    never pay; the text and version live in src/modules/partner-trust/conduct.ts) before submitting. Append-only legal
 *    record like partner_agreements: version, SHA-256 of the exact text shown, typed name, time, hashed IP, user agent.
 *
 * Money demand reports are support tickets (category fraud_report, relatedType "organization", relatedId = the
 * partner organisation), not rows here.
 */
import { sql } from "drizzle-orm";
import { boolean, char, check, foreignKey, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, pk, timestamps, tstz } from "./_shared";
import { organizations, users } from "./core";

/** phone = E.164; email = lower-case; partner_id = the number on the partner ID card, upper-case without spaces or hyphens. */
export const PARTNER_IDENTIFIER_KINDS = ["phone", "email", "partner_id"] as const;
export type PartnerIdentifierKind = (typeof PARTNER_IDENTIFIER_KINDS)[number];

export const partnerCheckEntries = pgTable(
  "partner_check_entries",
  {
    id: pk(),
    /** The recruitment partner (type checked by the service). Deleting the organisation deletes the entry and its contacts. */
    organizationId: uuid()
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Name shown on the public page, e.g. "Sri Sai Manpower Consultants" (defaults to the organisation name). */
    publicName: text().notNull(),
    /** Optional area shown on the public page, e.g. "Srikakulam, Andhra Pradesh". */
    publicArea: text(),
    /** false = hidden by staff; the identifiers are kept so showing the partner again is one click. */
    isListed: boolean().notNull().default(true),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("partner_check_entries_org_uq").on(t.organizationId),
    index("partner_check_entries_created_by_idx").on(t.createdByUserId),
    index("partner_check_entries_updated_by_idx").on(t.updatedByUserId),
    check("partner_check_entries_name_chk", sql`btrim(${t.publicName}) <> '' and char_length(${t.publicName}) <= 120`),
    check("partner_check_entries_area_chk", sql`${t.publicArea} is null or (btrim(${t.publicArea}) <> '' and char_length(${t.publicArea}) <= 120)`),
  ],
);

/** Official contacts that confirm a listed partner on the public check page (exact match only). */
export const partnerCheckIdentifiers = pgTable(
  "partner_check_identifiers",
  {
    id: pk(),
    /** FK named below: the generated name would be 62 bytes, too close to PostgreSQL's 63-byte limit. */
    entryId: uuid().notNull(),
    kind: text({ enum: PARTNER_IDENTIFIER_KINDS }).notNull(),
    /** Canonical form (see PARTNER_IDENTIFIER_KINDS); the public check compares exact values. */
    value: text().notNull(),
    ...createdAtOnly,
  },
  (t) => [
    // One identifier confirms one partner only (hidden entries included), so an answer is never ambiguous; also the lookup index.
    uniqueIndex("partner_check_identifiers_value_uq").on(t.kind, t.value),
    index("partner_check_identifiers_entry_idx").on(t.entryId),
    foreignKey({ name: "partner_check_identifiers_entry_fk", columns: [t.entryId], foreignColumns: [partnerCheckEntries.id] }).onDelete("cascade"),
    check(
      "partner_check_identifiers_value_chk",
      sql`(${t.kind} = 'phone' and ${t.value} ~ '^[+][1-9][0-9]{7,14}$') or (${t.kind} = 'email' and ${t.value} = lower(${t.value}) and ${t.value} ~ '^[^@[:space:]]+@[^@[:space:]]+$' and char_length(${t.value}) <= 254) or (${t.kind} = 'partner_id' and ${t.value} ~ '^[0-9A-Z]{4,20}$')`,
    ),
  ],
);

/**
 * Code of conduct acceptances: one row per partner member per version (append-only; a new version needs a new
 * acceptance). Legal record like partner_agreements: the organisation FK has no cascade (organisations are
 * soft-deleted, so the record blocks a hard delete); users are anonymised, never deleted, so the acceptor link becomes
 * null only if a user row is ever removed. Visible to staff with partners.view and to the partner's own members.
 */
export const partnerConductAcceptances = pgTable(
  "partner_conduct_acceptances",
  {
    id: pk(),
    /** FK named below: the generated name would be exactly 63 bytes. */
    organizationId: uuid().notNull(),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** PARTNER_CONDUCT.version at acceptance, e.g. "2026.1". */
    version: text().notNull(),
    /** Hex SHA-256 of the exact code of conduct text shown (tamper evidence). */
    textSha256: char({ length: 64 }).notNull(),
    /** Full name typed by the member (electronic acceptance). */
    acceptedByName: text().notNull(),
    /** HMAC of the accepting IP address, never the raw IP. */
    ipHash: text(),
    /** Truncated to 400 characters by the service (as partner_agreements). */
    userAgent: text(),
    acceptedAt: tstz().notNull().defaultNow(),
  },
  (t) => [
    // One acceptance per member per version (the submission gate looks up organisation + member + current version).
    uniqueIndex("partner_conduct_acceptances_org_user_version_uq").on(t.organizationId, t.userId, t.version),
    index("partner_conduct_acceptances_org_idx").on(t.organizationId, t.acceptedAt),
    index("partner_conduct_acceptances_user_idx").on(t.userId),
    foreignKey({ name: "partner_conduct_acceptances_org_fk", columns: [t.organizationId], foreignColumns: [organizations.id] }),
    check("partner_conduct_acceptances_version_chk", sql`${t.version} ~ '^[0-9]{4}[.][0-9]{1,2}$'`),
    check("partner_conduct_acceptances_sha_chk", sql`${t.textSha256} ~ '^[0-9a-f]{64}$'`),
    check("partner_conduct_acceptances_name_chk", sql`char_length(btrim(${t.acceptedByName})) between 2 and 120`),
    check("partner_conduct_acceptances_user_agent_chk", sql`${t.userAgent} is null or char_length(${t.userAgent}) <= 400`),
  ],
);
