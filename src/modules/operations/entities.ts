import "server-only";

import { sql, type SQL } from "drizzle-orm";

import type { DbOrTx } from "@/db";
import type { PlatformPermission } from "@/config/permissions";

import type { NoteEntityType, RelatedEntityType } from "./constants";
import { RELATED_ENTITY_PERMISSION } from "./task-rules";

/**
 * Read-only lookups for polymorphic references (internal notes, task / ticket "related" links, thread
 * contexts): does the entity exist, which organisation does it concern, what is its reference code, and does it
 * belong to an organisation? Raw parameterised SQL keeps this module independent of later-layer services.
 */

const TABLE: Record<RelatedEntityType, string> = {
  lead: "leads",
  enquiry: "enquiries",
  requirement: "requirement_requests",
  ticket: "support_tickets",
  task: "tasks",
  organization: "organizations",
  candidate: "candidate_profiles",
  application: "applications",
  job: "jobs",
  placement: "placements",
  partner_assignment: "partner_assignments",
  partner_submission: "partner_submissions",
  interview: "interviews",
  offer: "offers",
  cv_submission: "cv_submissions",
  booking_slot: "booking_slots",
  help_request: "help_requests",
};

/**
 * Staff permission needed to read (and annotate) each kind of entity (one list with the task visibility rule,
 * task-rules.ts). Tasks are open to every staff member.
 */
export const ENTITY_STAFF_PERMISSION: Record<RelatedEntityType, PlatformPermission | null> = RELATED_ENTITY_PERMISSION;

/** Column shown as a record's label in task lists: a reference code, or a business name. Never a person's name. */
const LABEL_COLUMN: Record<RelatedEntityType, string | null> = {
  lead: "code",
  enquiry: "code",
  requirement: "code",
  ticket: "code",
  task: null,
  organization: "name",
  candidate: null,
  application: "code",
  job: "code",
  placement: "code",
  partner_assignment: null,
  partner_submission: "code",
  interview: "code",
  offer: "code",
  cv_submission: "code",
  booking_slot: "code",
  help_request: "code",
};

export async function entityExists(tx: DbOrTx, type: RelatedEntityType, id: string): Promise<boolean> {
  const result = await tx.execute<{ ok: number }>(sql`select 1 as ok from ${sql.identifier(TABLE[type])} where id = ${id} limit 1`);
  return result.rows.length > 0;
}

/**
 * The organisation a linked record concerns (the organisation itself, a requirement's, lead's or job's
 * organisation, or the requirement of an interview day). Tasks take it from here, never from a form.
 */
export async function entityOrganizationId(tx: DbOrTx, type: RelatedEntityType, id: string): Promise<string | null> {
  let query: SQL;
  switch (type) {
    case "organization":
      return id;
    case "requirement":
      query = sql`select organization_id as org from requirement_requests where id = ${id}`;
      break;
    case "lead":
      query = sql`select organization_id as org from leads where id = ${id}`;
      break;
    case "job":
      query = sql`select organization_id as org from jobs where id = ${id}`;
      break;
    case "booking_slot":
      query = sql`select r.organization_id as org from booking_slots b join requirement_requests r on r.id = b.requirement_id where b.id = ${id}`;
      break;
    default:
      return null;
  }
  const result = await tx.execute<{ org: string | null }>(sql`${query} limit 1`);
  return result.rows[0]?.org ?? null;
}

/** Labels (codes or organisation names) of records of one kind, by id. One query; unknown ids are left out. */
export async function entityLabels(tx: DbOrTx, type: RelatedEntityType, ids: readonly string[]): Promise<Map<string, string>> {
  const column = LABEL_COLUMN[type];
  if (!column || !ids.length) return new Map();
  const list = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );
  const result = await tx.execute<{ id: string; label: string | null }>(
    sql`select id::text as id, ${sql.identifier(column)} as label from ${sql.identifier(TABLE[type])} where id in (${list})`,
  );
  return new Map(result.rows.filter((r) => r.label).map((r) => [r.id, r.label as string]));
}

/** One record's label (null when the kind has none or the record is gone). */
export async function entityLabel(tx: DbOrTx, type: RelatedEntityType, id: string): Promise<string | null> {
  return (await entityLabels(tx, type, [id])).get(id) ?? null;
}

/**
 * Whether an organisation is a party to the entity (employer of the job / requirement / placement, partner
 * that owns the assignment / submission / application, unlocked or applying candidate).
 */
export async function organizationOwnsEntity(tx: DbOrTx, type: NoteEntityType, id: string, organizationId: string): Promise<boolean> {
  let query: SQL | null = null;
  switch (type) {
    case "organization":
      return id === organizationId;
    case "requirement":
      query = sql`select 1 from requirement_requests where id = ${id} and organization_id = ${organizationId}`;
      break;
    case "job":
      query = sql`select 1 from jobs where id = ${id} and organization_id = ${organizationId} and deleted_at is null`;
      break;
    case "application":
      query = sql`select 1 from applications a join jobs j on j.id = a.job_id where a.id = ${id} and (j.organization_id = ${organizationId} or a.partner_organization_id = ${organizationId})`;
      break;
    case "placement":
      query = sql`select 1 from placements where id = ${id} and (organization_id = ${organizationId} or partner_organization_id = ${organizationId})`;
      break;
    case "partner_assignment":
      query = sql`select 1 from partner_assignments where id = ${id} and partner_organization_id = ${organizationId}`;
      break;
    case "partner_submission":
      query = sql`select 1 from partner_submissions where id = ${id} and partner_organization_id = ${organizationId}`;
      break;
    case "candidate":
      query = sql`select 1 where exists (
          select 1 from applications a join jobs j on j.id = a.job_id where a.candidate_id = ${id} and (j.organization_id = ${organizationId} or a.partner_organization_id = ${organizationId})
        ) or exists (
          select 1 from profile_unlocks u where u.candidate_id = ${id} and u.organization_id = ${organizationId} and u.revoked_at is null and (u.expires_at is null or u.expires_at > now())
        ) or exists (
          select 1 from partner_submissions s where s.candidate_id = ${id} and s.partner_organization_id = ${organizationId}
        )`;
      break;
    default:
      return false;
  }
  const result = await tx.execute<{ "?column?": number }>(sql`${query} limit 1`);
  return result.rows.length > 0;
}
