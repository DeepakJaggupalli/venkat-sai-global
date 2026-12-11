import "server-only";

import { and, eq, ne, or } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { organizations, partnerCheckEntries, partnerCheckIdentifiers, partnerConductAcceptances, staffVerificationIdentifiers, staffVerifications } from "@/db/schema";
import { PARTNER_IDENTIFIER_KINDS, type PartnerIdentifierKind } from "@/db/schema/partner-trust";
import type { StaffIdentifierKind } from "@/db/schema/staff-verifications";
import { ActionError } from "@/lib/actions";
import { sha256Hex } from "@/lib/crypto";
import { audit } from "@/modules/audit";
import { orgCan, staffCan, type OrgContext, type StaffContext } from "@/modules/identity/authz";
import type { SessionUser } from "@/modules/identity/session";
import { notifyStaff } from "@/modules/notifications";
import { pgError } from "@/modules/operations/internal";
import { staffTicketHref } from "@/modules/operations/links";
import { isFeatureEnabled } from "@/modules/settings";
import { officeContacts } from "@/modules/staff-check/queries";
import { matchOfficeContact, parseStaffCheckQuery, type FraudReportKind } from "@/modules/staff-check/rules";
import { identifierField } from "@/modules/staff-check/schemas";

import { conductText, PARTNER_CONDUCT } from "./conduct";
import { countPartnerMoneyReports, findPartnerIdentifierOwner, listReporterPartners } from "./queries";
import { isPartnerMoneyReportKind, MONEY_REPORT_KIND, PARTNER_IDENTIFIER_LABELS, partnerCheckState, partnerReportNote, toStaffCandidates, type PartnerCheckState } from "./rules";
import { partnerIdentifierField, type PartnerCheckEntryInput } from "./schemas";
import type { PartnerIdentifiers } from "./types";

/**
 * Writes of "Sourcing partner trust": the partner check list (partners.manage), the cross-check with the staff list,
 * the code of conduct acceptance (a partner member, for themselves) and linking a money report to a partner.
 */

function assertCanManage(ctx: StaffContext): void {
  if (!staffCan(ctx, "partners.manage")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

const FIX_FIELDS = "Please correct the highlighted fields.";

function identifierRows(entryId: string, identifiers: PartnerIdentifiers) {
  return PARTNER_IDENTIFIER_KINDS.flatMap((kind) => identifiers[kind].map((value) => ({ entryId, kind, value })));
}

function countsOf(identifiers: PartnerIdentifiers): Record<string, number> {
  return Object.fromEntries(PARTNER_IDENTIFIER_KINDS.map((k) => [k, identifiers[k].length]));
}

/** Office numbers and emails are confirmed for everyone (contact settings): they never confirm one partner. */
async function assertNoOfficeContacts(identifiers: PartnerIdentifiers): Promise<void> {
  const office = await officeContacts();
  const errors: Record<string, string[]> = {};
  for (const kind of ["phone", "email"] as const) {
    const hits = identifiers[kind].filter((value) => matchOfficeContact([{ kind, value }], office));
    if (hits.length) errors[partnerIdentifierField(kind)] = hits.map((v) => `${v} is an office ${PARTNER_IDENTIFIER_LABELS[kind].one}. Add only the partner's own contacts.`);
  }
  if (Object.keys(errors).length) throw new ActionError(FIX_FIELDS, { fieldErrors: errors });
}

/** A contact that confirms a listed team member (Verify our staff) never also confirms a partner, so every answer is unambiguous. */
async function assertNotStaffIdentifiers(identifiers: PartnerIdentifiers): Promise<void> {
  const wanted = toStaffCandidates(identifiers).map((c) => and(eq(staffVerificationIdentifiers.kind, c.kind), eq(staffVerificationIdentifiers.value, c.value)));
  if (!wanted.length) return;
  const taken = await db
    .select({ kind: staffVerificationIdentifiers.kind, value: staffVerificationIdentifiers.value, publicName: staffVerifications.publicName })
    .from(staffVerificationIdentifiers)
    .innerJoin(staffVerifications, eq(staffVerifications.id, staffVerificationIdentifiers.verificationId))
    .where(or(...wanted));
  if (!taken.length) return;
  const errors: Record<string, string[]> = {};
  for (const t of taken) (errors[partnerIdentifierField(t.kind === "staff_id" ? "partner_id" : t.kind)] ??= []).push(`${t.value} already confirms ${t.publicName} on Verify our staff`);
  throw new ActionError(FIX_FIELDS, { fieldErrors: errors });
}

/** One identifier confirms one partner only: name the values another partner already has. */
async function assertPartnerIdentifiersFree(identifiers: PartnerIdentifiers, exceptEntryId: string | null): Promise<void> {
  const wanted = PARTNER_IDENTIFIER_KINDS.flatMap((kind) => identifiers[kind].map((value) => and(eq(partnerCheckIdentifiers.kind, kind), eq(partnerCheckIdentifiers.value, value))));
  if (!wanted.length) return;
  const taken = await db
    .select({ kind: partnerCheckIdentifiers.kind, value: partnerCheckIdentifiers.value, publicName: partnerCheckEntries.publicName })
    .from(partnerCheckIdentifiers)
    .innerJoin(partnerCheckEntries, eq(partnerCheckEntries.id, partnerCheckIdentifiers.entryId))
    .where(and(or(...wanted), exceptEntryId ? ne(partnerCheckIdentifiers.entryId, exceptEntryId) : undefined));
  if (!taken.length) return;
  const errors: Record<string, string[]> = {};
  for (const t of taken) (errors[partnerIdentifierField(t.kind)] ??= []).push(`${t.value} already confirms the partner ${t.publicName}`);
  throw new ActionError(FIX_FIELDS, { fieldErrors: errors });
}

function rethrowUnique(error: unknown): never {
  const { constraint } = pgError(error);
  if (constraint === "partner_check_entries_org_uq") throw new ActionError("This partner is already on the public check. Open its trust page to edit it.", { fieldErrors: { organizationId: ["Already on the public check"] } });
  if (constraint === "partner_check_identifiers_value_uq") throw new ActionError("One of these contacts already confirms another partner. Refresh the page and try again.");
  throw error;
}

/**
 * Put a recruitment partner on the public check (it must be a non-deleted recruitment partner, and it must have
 * agreed) or edit its entry: public name, area and the official contacts that confirm it (replaced as a whole).
 * Office contacts, contacts of listed team members and contacts of other partners are refused.
 */
export async function savePartnerCheckEntry(ctx: StaffContext, input: PartnerCheckEntryInput): Promise<{ id: string; organizationId: string }> {
  assertCanManage(ctx);
  await assertNoOfficeContacts(input.identifiers);
  await assertNotStaffIdentifiers(input.identifiers);
  await assertPartnerIdentifiersFree(input.identifiers, input.id ?? null);
  const counts = countsOf(input.identifiers);
  try {
    return await db.transaction(async (tx) => {
      if (input.id) {
        const [row] = await tx
          .update(partnerCheckEntries)
          .set({ publicName: input.publicName, publicArea: input.publicArea, updatedByUserId: ctx.user.id })
          .where(eq(partnerCheckEntries.id, input.id))
          .returning({ id: partnerCheckEntries.id, organizationId: partnerCheckEntries.organizationId });
        if (!row) throw new ActionError("This entry no longer exists. Refresh the page.", { code: "not_found" });
        await tx.delete(partnerCheckIdentifiers).where(eq(partnerCheckIdentifiers.entryId, row.id));
        const rows = identifierRows(row.id, input.identifiers);
        if (rows.length) await tx.insert(partnerCheckIdentifiers).values(rows);
        await audit({ action: "partner_check.updated", entityType: "partner_check_entry", entityId: row.id, organizationId: row.organizationId, metadata: { counts }, actorUserId: ctx.user.id, actorType: "staff", tx });
        return row;
      }
      if (!input.organizationId) throw new ActionError("Choose the partner.", { fieldErrors: { organizationId: ["Choose the partner"] } });
      const [org] = await tx
        .select({ id: organizations.id, deletedAt: organizations.deletedAt })
        .from(organizations)
        .where(and(eq(organizations.id, input.organizationId), eq(organizations.type, "recruitment_partner")))
        .limit(1);
      if (!org) throw new ActionError("Choose a recruitment partner.", { fieldErrors: { organizationId: ["Not a recruitment partner"] } });
      if (org.deletedAt) throw new ActionError("This partner has been removed.", { fieldErrors: { organizationId: ["This partner has been removed"] } });
      const [row] = await tx
        .insert(partnerCheckEntries)
        .values({ organizationId: org.id, publicName: input.publicName, publicArea: input.publicArea, createdByUserId: ctx.user.id, updatedByUserId: ctx.user.id })
        .returning({ id: partnerCheckEntries.id, organizationId: partnerCheckEntries.organizationId });
      const rows = identifierRows(row!.id, input.identifiers);
      if (rows.length) await tx.insert(partnerCheckIdentifiers).values(rows);
      await audit({ action: "partner_check.created", entityType: "partner_check_entry", entityId: row!.id, organizationId: org.id, metadata: { counts, agreed: true }, actorUserId: ctx.user.id, actorType: "staff", tx });
      return row!;
    });
  } catch (error) {
    if (error instanceof ActionError) throw error;
    rethrowUnique(error);
  }
}

/** Show or hide a partner on the public check (its contacts are kept). Returns the organisation id. */
export async function setPartnerCheckListed(ctx: StaffContext, id: string, listed: boolean): Promise<{ organizationId: string }> {
  assertCanManage(ctx);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(partnerCheckEntries)
      .set({ isListed: listed, updatedByUserId: ctx.user.id })
      .where(eq(partnerCheckEntries.id, id))
      .returning({ organizationId: partnerCheckEntries.organizationId });
    if (!row) throw new ActionError("This entry no longer exists. Refresh the page.", { code: "not_found" });
    await audit({ action: listed ? "partner_check.shown" : "partner_check.hidden", entityType: "partner_check_entry", entityId: id, organizationId: row.organizationId, actorUserId: ctx.user.id, actorType: "staff", tx });
    return row;
  });
}

/** Take a partner off the public check, with its contacts. Returns the organisation id. */
export async function removePartnerCheckEntry(ctx: StaffContext, id: string): Promise<{ organizationId: string }> {
  assertCanManage(ctx);
  return db.transaction(async (tx) => {
    const [row] = await tx.delete(partnerCheckEntries).where(eq(partnerCheckEntries.id, id)).returning({ organizationId: partnerCheckEntries.organizationId });
    if (!row) throw new ActionError("This entry no longer exists. Refresh the page.", { code: "not_found" });
    await audit({ action: "partner_check.removed", entityType: "partner_check_entry", entityId: id, organizationId: row.organizationId, actorUserId: ctx.user.id, actorType: "staff", tx });
    return row;
  });
}

/**
 * Called by the staff list (staff-check saveStaffVerification): a contact on a partner's check list never also
 * confirms a team member. Errors use the staff form's field names.
 */
export async function assertNotPartnerIdentifiers(identifiers: Record<StaffIdentifierKind, string[]>): Promise<void> {
  const wanted = (Object.keys(identifiers) as StaffIdentifierKind[]).flatMap((kind) =>
    identifiers[kind].map((value) => and(eq(partnerCheckIdentifiers.kind, kind === "staff_id" ? "partner_id" : kind), eq(partnerCheckIdentifiers.value, value))),
  );
  if (!wanted.length) return;
  const taken = await db
    .select({ kind: partnerCheckIdentifiers.kind, value: partnerCheckIdentifiers.value, publicName: partnerCheckEntries.publicName })
    .from(partnerCheckIdentifiers)
    .innerJoin(partnerCheckEntries, eq(partnerCheckEntries.id, partnerCheckIdentifiers.entryId))
    .where(or(...wanted));
  if (!taken.length) return;
  const errors: Record<string, string[]> = {};
  for (const t of taken) (errors[identifierField(t.kind === "partner_id" ? "staff_id" : t.kind)] ??= []).push(`${t.value} already confirms the sourcing partner ${t.publicName}`);
  throw new ActionError(FIX_FIELDS, { fieldErrors: errors });
}

// ---------------------------------------------------------------------------
// Code of conduct
// ---------------------------------------------------------------------------

/**
 * A partner member accepts the current code of conduct for themselves (partner.candidates.submit). Evidence: version,
 * SHA-256 of the exact text, typed name, time, hashed IP and user agent. Accepting the same version again records
 * nothing new (`recorded: false`).
 */
export async function acceptPartnerConduct(
  ctx: OrgContext<"recruitment_partner">,
  input: { version: string; acceptedByName: string },
  evidence: { ipHash: string | null; userAgent: string | null },
  now: Date = new Date(),
): Promise<{ recorded: boolean }> {
  if (ctx.orgType !== "recruitment_partner" || ctx.organization.type !== "recruitment_partner" || !orgCan(ctx, "partner.candidates.submit")) {
    throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  }
  if (input.version !== PARTNER_CONDUCT.version) {
    throw new ActionError("The code of conduct has changed. Reload the page and read the new version.", { code: "conduct_changed", fieldErrors: { version: ["The code of conduct has changed"] } });
  }
  const textSha256 = sha256Hex(conductText());
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(partnerConductAcceptances)
      .values({
        organizationId: ctx.organization.id,
        userId: ctx.user.id,
        version: PARTNER_CONDUCT.version,
        textSha256,
        acceptedByName: input.acceptedByName.trim(),
        ipHash: evidence.ipHash,
        userAgent: evidence.userAgent?.slice(0, 400) ?? null,
        acceptedAt: now,
      })
      .onConflictDoNothing({ target: [partnerConductAcceptances.organizationId, partnerConductAcceptances.userId, partnerConductAcceptances.version] })
      .returning({ id: partnerConductAcceptances.id });
    if (!row) return { recorded: false };
    await audit({
      action: "partner_conduct.accepted",
      entityType: "partner_conduct_acceptance",
      entityId: row.id,
      organizationId: ctx.organization.id,
      actorUserId: ctx.user.id,
      metadata: { version: PARTNER_CONDUCT.version, textSha256 },
      tx,
    });
    return { recorded: true };
  });
}

// ---------------------------------------------------------------------------
// Money reports
// ---------------------------------------------------------------------------

export type PartnerReportLink = { organizationId: string; partnerName: string; linkedBy: "chosen" | "identifier"; note: string };

/**
 * Which sourcing partner a public money report is about, or null (always null while ops.partner_trust is off, and
 * for report kinds that are not a money demand, see PARTNER_MONEY_REPORT_KINDS):
 * - a partner the signed-in reporter chose with the partner kind, which must be one that submitted their own profile
 *   (checked here; a guest, another kind or any other id is refused on the partnerOrganizationId field), else
 * - the partner whose check list holds the number, email or ID used (hidden or unverified partners included).
 * The note is for staff only. The reporter-visible subject and messages never name the partner.
 */
export async function resolvePartnerReportLink(input: {
  kind: FraudReportKind;
  suspect?: string | null;
  partnerOrganizationId?: string | null;
  user: SessionUser | null;
}): Promise<PartnerReportLink | null> {
  if (!(await isFeatureEnabled("ops.partner_trust"))) return null;
  if (input.partnerOrganizationId) {
    const options = input.kind === MONEY_REPORT_KIND && input.user ? await listReporterPartners(input.user) : [];
    const chosen = options.find((o) => o.organizationId === input.partnerOrganizationId);
    if (!chosen) throw new ActionError("Choose a partner from the list.", { code: "invalid", fieldErrors: { partnerOrganizationId: ["Choose a partner from the list"] } });
    return link(chosen.organizationId, chosen.name, "chosen", { checkState: await checkStateOf(chosen.organizationId) });
  }
  if (!isPartnerMoneyReportKind(input.kind)) return null;
  const candidates = input.suspect ? parseStaffCheckQuery(input.suspect) : [];
  const owner = await findPartnerIdentifierOwner(candidates);
  if (!owner) return null;
  return link(owner.organizationId, owner.organizationName, "identifier", { checkState: owner.checkState, identifier: owner.kind });
}

/** The public check state of a partner chosen by the reporter (null when it has no entry). */
async function checkStateOf(organizationId: string): Promise<PartnerCheckState | null> {
  const [row] = await db
    .select({
      isListed: partnerCheckEntries.isListed,
      orgType: organizations.type,
      orgStatus: organizations.status,
      orgDeletedAt: organizations.deletedAt,
      orgVerificationExpiresAt: organizations.verificationExpiresAt,
    })
    .from(partnerCheckEntries)
    .innerJoin(organizations, eq(organizations.id, partnerCheckEntries.organizationId))
    .where(eq(partnerCheckEntries.organizationId, organizationId))
    .limit(1);
  return row ? partnerCheckState(row) : null;
}

async function link(
  organizationId: string,
  partnerName: string,
  linkedBy: "chosen" | "identifier",
  state: { checkState: PartnerCheckState | null; identifier?: PartnerIdentifierKind },
): Promise<PartnerReportLink> {
  const earlier = await countPartnerMoneyReports(organizationId);
  const note = partnerReportNote({ partnerName, linkedBy, identifier: state.identifier, checkState: state.checkState, earlierReports: earlier.total, openReports: earlier.open });
  return { organizationId, partnerName, linkedBy, note };
}

/**
 * Tell staff who manage partners (in-app and email) that a report is linked to a partner. Never the reporter's
 * name, contacts or words; the partner itself is never told.
 */
export async function notifyPartnerMoneyReport(tx: DbOrTx, input: { ticketId: string; ticketCode: string; partnerName: string; paid: boolean; linkedBy: "chosen" | "identifier" }): Promise<void> {
  await notifyStaff(
    {
      event: "partner_trust.money_reported",
      permission: "partners.manage",
      data: { partnerName: input.partnerName, code: input.ticketCode, paid: input.paid, linkedBy: input.linkedBy },
      link: staffTicketHref(input.ticketId),
      dedupeKey: `partner-money:${input.ticketId}`,
    },
    { tx },
  );
}
