import "server-only";

import { and, eq, ne, or } from "drizzle-orm";

import { db } from "@/db";
import { staffVerificationIdentifiers, staffVerifications, users } from "@/db/schema";
import { STAFF_IDENTIFIER_KINDS, type StaffIdentifierKind } from "@/db/schema/staff-verifications";
import { ActionError } from "@/lib/actions";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logSecurityEvent } from "@/modules/audit";
import { FileValidationError, storeFile } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import type { SessionUser } from "@/modules/identity/session";
import { pgError } from "@/modules/operations/internal";
import { createFraudReportTicket, FRAUD_REPORT_FILE_SOURCE, purgeOldFraudReports } from "@/modules/operations/fraud-reports";
import { findConfirmingPartner } from "@/modules/partner-trust/queries";
import { assertNotPartnerIdentifiers, notifyPartnerMoneyReport, resolvePartnerReportLink } from "@/modules/partner-trust/service";
import { assertFeature } from "@/modules/settings/feature-gate";

import { findConfirmingStaff, findIdentifierOwner, officeContacts, reportKeepDays } from "./queries";
import {
  composeFraudReport,
  isEvidenceType,
  matchOfficeContact,
  parseStaffCheckQuery,
  REPORT_EVIDENCE_MAX_BYTES,
  REPORT_LIMITS,
  STAFF_CHECK_LIMITS,
  STAFF_IDENTIFIER_LABELS,
  suspectMatchNote,
  type SuspectMatch,
} from "./rules";
import { identifierField, type FraudReportInput, type StaffVerificationFormInput } from "./schemas";
import type { FraudReportResult, StaffCheckResult } from "./types";

/**
 * "Verify our staff": the public check, the public fake job report and the Command Centre list of team members the
 * check may confirm. Public functions check the switch (site.staff_check) and rate-limit per network; staff functions
 * need users.manage. Lookups are never stored.
 */

const NOT_FOUND: StaffCheckResult = Object.freeze({ status: "not_found" });
const DAY_MS = 86_400_000;

type Limit = { key: string; limit: number; windowSeconds: number };

/** Apply fixed-window limits in order; the first one exceeded refuses the request. */
async function enforce(limits: Limit[], message: string, form: string, ipHash: string | null): Promise<void> {
  for (const l of limits) {
    if ((await rateLimit(l.key, l.limit, l.windowSeconds)).allowed) continue;
    await logSecurityEvent({ type: "form_rate_limited", severity: "info", metadata: { form, ipHash } });
    throw new ActionError(message, { code: "rate_limited" });
  }
}

/**
 * The public check. A value that confirms a listed team member whose account is still active staff returns their
 * public name and role; one that confirms a listed, verified sourcing partner (ops.partner_trust) returns its public
 * name and area; an office number or email (contact settings) returns which kind it is; everything else returns the
 * same "not found" object. Order: staff, partner, office.
 */
export async function checkStaffIdentifier(query: string, meta: { ipHash: string | null }): Promise<StaffCheckResult> {
  await assertFeature("site.staff_check");
  const candidates = parseStaffCheckQuery(query);
  if (!candidates.length) {
    throw new ActionError("Enter a phone number, email address or staff ID card number.", { code: "invalid_query", fieldErrors: { query: ["Enter a phone number, email address or staff ID card number"] } });
  }
  if (meta.ipHash) {
    await enforce(
      [
        { key: `staff-check:ip:${meta.ipHash}`, ...STAFF_CHECK_LIMITS.ip },
        { key: `staff-check:ip-day:${meta.ipHash}`, ...STAFF_CHECK_LIMITS.ipDay },
      ],
      "Too many checks from your network in a short time. Please wait a little and try again, or call us.",
      "staff_check",
      meta.ipHash,
    );
  }
  const staff = await findConfirmingStaff(candidates);
  if (staff) return { status: "staff", name: staff.publicName, role: staff.publicRole, matchedBy: staff.kind };
  const partner = await findConfirmingPartner(candidates);
  if (partner) return { status: "partner", name: partner.publicName, area: partner.publicArea, matchedBy: partner.kind };
  const office = matchOfficeContact(candidates, await officeContacts());
  return office ? { status: "office", kind: office } : NOT_FOUND;
}

export type ReportUpload = { data: Uint8Array; name: string; type: string | null };

async function suspectMatch(suspect: string | undefined): Promise<SuspectMatch> {
  const candidates = suspect ? parseStaffCheckQuery(suspect) : [];
  if (!candidates.length) return null;
  const owner = await findIdentifierOwner(candidates);
  if (owner) return { kind: "staff", ...owner };
  const office = matchOfficeContact(candidates, await officeContacts());
  return office ? { kind: "office", identifier: office } : null;
}

function evidenceError(message: string): ActionError {
  return new ActionError(message, { code: "invalid_file", fieldErrors: { evidence: [message] } });
}

/**
 * A public fake job, agent or message report → a support ticket (category fraud_report, high, urgent once money was
 * paid). Signed-in reporters are linked to their account; guests may give a name, phone and email (with consent) or
 * nothing. The optional screenshot goes through the files pipeline (sniffing, metadata stripping, malware scan,
 * private storage). Honeypot hits are dropped silently. A report about a sourcing partner (chosen by a signed-in
 * reporter, or whose check list holds the number used) is linked to the partner organisation (relatedType
 * "organization") with a staff-only note, and staff who manage partners are told; the partner never is.
 */
export async function submitFraudReport(input: FraudReportInput, upload: ReportUpload | null, meta: { ipHash: string | null; user: SessionUser | null }): Promise<FraudReportResult> {
  if (input.website?.trim()) {
    await logSecurityEvent({ type: "form_honeypot_triggered", severity: "info", metadata: { form: "fraud_report" } });
    return { code: null };
  }
  await assertFeature("site.staff_check");
  const user = meta.user;
  const evidence = upload && upload.data.byteLength > 0 ? upload : null;
  if (evidence && evidence.data.byteLength > REPORT_EVIDENCE_MAX_BYTES) throw evidenceError("The file is larger than 4 MB");
  if (evidence?.type && !isEvidenceType(evidence.type)) throw evidenceError("Choose a JPG, PNG or WebP image or a PDF");
  const guestContact = user ? null : (input.email ?? input.phone ?? null);
  if (!user && (input.email || input.phone) && !input.consentToContact) {
    throw new ActionError("Agree that we may contact you, or leave your phone and email empty.", { fieldErrors: { consentToContact: ["Agree that we may contact you, or leave your phone and email empty"] } });
  }

  await enforce(
    [
      ...(meta.ipHash
        ? [
            { key: `fraud-report:ip:${meta.ipHash}`, ...REPORT_LIMITS.ip },
            { key: `fraud-report:ip-day:${meta.ipHash}`, ...REPORT_LIMITS.ipDay },
          ]
        : []),
      ...(user ? [{ key: `fraud-report:user:${user.id}`, ...REPORT_LIMITS.user }] : []),
      ...(guestContact ? [{ key: `fraud-report:contact:${guestContact}`, ...REPORT_LIMITS.contact }] : []),
    ],
    "You have sent several reports in a short time. Please wait a little, or call us.",
    "fraud_report",
    meta.ipHash,
  );

  const report = composeFraudReport({
    kind: input.kind,
    paidMoney: input.paidMoney,
    suspect: input.suspect,
    details: input.details,
    locale: input.locale,
    hasEvidence: Boolean(evidence),
    contact: user ? "account" : guestContact ? "given" : "none",
  });
  const partnerLink = await resolvePartnerReportLink({ kind: input.kind, suspect: input.suspect, partnerOrganizationId: input.partnerOrganizationId, user });
  const staffNote = [suspectMatchNote(await suspectMatch(input.suspect)), partnerLink?.note].filter(Boolean).join("\n\n") || null;
  const requester = user
    ? { userId: user.id, name: user.displayName, email: user.email, phone: user.phone }
    : { userId: null, name: input.name?.trim() || null, email: input.email ?? null, phone: input.phone ?? null };

  try {
    return await db.transaction(async (tx) => {
      const stored = evidence
        ? await storeFile({
            data: evidence.data,
            originalName: evidence.name || "screenshot",
            declaredMimeType: evidence.type,
            purpose: "ticket_attachment",
            ownerUserId: user?.id ?? null,
            visibility: "private",
            metadata: { source: FRAUD_REPORT_FILE_SOURCE },
            tx,
          })
        : null;
      // The ticket_attachment policy also allows Office files: a report takes images and PDFs only (rolls back).
      if (stored && !isEvidenceType(stored.mimeType)) throw evidenceError("Choose a JPG, PNG or WebP image or a PDF");
      const ticket = await createFraudReportTicket(
        {
          requester,
          subject: report.subject,
          message: report.message,
          priority: report.priority,
          locale: input.locale,
          attachmentFileIds: stored ? [stored.id] : [],
          staffNote,
          ipHash: meta.ipHash,
          related: partnerLink ? { type: "organization", id: partnerLink.organizationId } : null,
        },
        tx,
      );
      if (partnerLink) {
        await notifyPartnerMoneyReport(tx, { ticketId: ticket.id, ticketCode: ticket.code, partnerName: partnerLink.partnerName, paid: input.paidMoney === "yes", linkedBy: partnerLink.linkedBy });
      }
      return { code: ticket.code };
    });
  } catch (error) {
    if (error instanceof FileValidationError) throw evidenceError(error.message);
    throw error;
  }
}

/** Daily retention (task staff_check.purge_reports): closed reports older than staff_check.report_keep_days. */
export async function purgeClosedFraudReports(now: Date = new Date()): Promise<{ keepDays: number; tickets: number; files: number }> {
  const keepDays = await reportKeepDays();
  const result = await purgeOldFraudReports(new Date(now.getTime() - keepDays * DAY_MS));
  return { keepDays, ...result };
}

// ---------------------------------------------------------------------------
// Command Centre (users.manage)
// ---------------------------------------------------------------------------

function assertCanManage(ctx: StaffContext): void {
  if (!staffCan(ctx, "users.manage")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

type Identifiers = Record<StaffIdentifierKind, string[]>;

function identifierRows(verificationId: string, identifiers: Identifiers) {
  return STAFF_IDENTIFIER_KINDS.flatMap((kind) => identifiers[kind].map((value) => ({ verificationId, kind, value })));
}

/** Office numbers and emails are confirmed by the contact settings: they must never confirm one person. */
async function assertNoOfficeContacts(identifiers: Identifiers): Promise<void> {
  const office = await officeContacts();
  const errors: Record<string, string[]> = {};
  for (const kind of ["phone", "email"] as const) {
    const hits = identifiers[kind].filter((value) => matchOfficeContact([{ kind, value }], office));
    if (hits.length) errors[identifierField(kind)] = hits.map((v) => `${v} is an office ${STAFF_IDENTIFIER_LABELS[kind].one}. Office contacts are confirmed for everyone; add only this person's own.`);
  }
  if (Object.keys(errors).length) throw new ActionError("Please correct the highlighted fields.", { fieldErrors: errors });
}

/** An identifier may confirm one person only: name the values another listed team member already has. */
async function assertIdentifiersFree(identifiers: Identifiers, exceptVerificationId: string | null): Promise<void> {
  const wanted = STAFF_IDENTIFIER_KINDS.flatMap((kind) => identifiers[kind].map((value) => and(eq(staffVerificationIdentifiers.kind, kind), eq(staffVerificationIdentifiers.value, value))));
  if (!wanted.length) return;
  const taken = await db
    .select({ kind: staffVerificationIdentifiers.kind, value: staffVerificationIdentifiers.value, publicName: staffVerifications.publicName })
    .from(staffVerificationIdentifiers)
    .innerJoin(staffVerifications, eq(staffVerifications.id, staffVerificationIdentifiers.verificationId))
    .where(and(or(...wanted), exceptVerificationId ? ne(staffVerificationIdentifiers.verificationId, exceptVerificationId) : undefined));
  if (!taken.length) return;
  const errors: Record<string, string[]> = {};
  for (const t of taken) (errors[identifierField(t.kind)] ??= []).push(`${t.value} already confirms ${t.publicName}`);
  throw new ActionError("Please correct the highlighted fields.", { fieldErrors: errors });
}

function rethrowUnique(error: unknown): never {
  const { constraint } = pgError(error);
  if (constraint === "staff_verifications_user_uq") throw new ActionError("This team member is already listed. Open their entry to edit it.", { fieldErrors: { userId: ["Already listed"] } });
  if (constraint === "staff_verification_identifiers_value_uq") throw new ActionError("One of these contacts already confirms another team member. Refresh the page and try again.");
  throw error;
}

/**
 * Add a team member (their staff account must be active, and they must have agreed) or edit one: public name, role
 * and the official contacts that confirm them (replaced as a whole).
 */
export async function saveStaffVerification(ctx: StaffContext, input: StaffVerificationFormInput): Promise<{ id: string }> {
  assertCanManage(ctx);
  await assertNoOfficeContacts(input.identifiers);
  await assertIdentifiersFree(input.identifiers, input.id ?? null);
  await assertNotPartnerIdentifiers(input.identifiers);
  const counts = Object.fromEntries(STAFF_IDENTIFIER_KINDS.map((k) => [k, input.identifiers[k].length]));
  try {
    return await db.transaction(async (tx) => {
      if (input.id) {
        const [row] = await tx
          .update(staffVerifications)
          .set({ publicName: input.publicName, publicRole: input.publicRole, updatedByUserId: ctx.user.id })
          .where(eq(staffVerifications.id, input.id))
          .returning({ id: staffVerifications.id });
        if (!row) throw new ActionError("This entry no longer exists. Refresh the page.", { code: "not_found" });
        await tx.delete(staffVerificationIdentifiers).where(eq(staffVerificationIdentifiers.verificationId, row.id));
        const rows = identifierRows(row.id, input.identifiers);
        if (rows.length) await tx.insert(staffVerificationIdentifiers).values(rows);
        await audit({ action: "staff_verification.updated", entityType: "staff_verification", entityId: row.id, metadata: { counts }, actorUserId: ctx.user.id, actorType: "staff", tx });
        return { id: row.id };
      }
      if (!input.userId) throw new ActionError("Choose the team member.", { fieldErrors: { userId: ["Choose the team member"] } });
      const [account] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, input.userId), eq(users.isStaff, true), eq(users.status, "active")))
        .limit(1);
      if (!account) throw new ActionError("Choose an active team member.", { fieldErrors: { userId: ["Not an active staff account"] } });
      const [row] = await tx
        .insert(staffVerifications)
        .values({ userId: account.id, publicName: input.publicName, publicRole: input.publicRole, createdByUserId: ctx.user.id, updatedByUserId: ctx.user.id })
        .returning({ id: staffVerifications.id });
      const rows = identifierRows(row!.id, input.identifiers);
      if (rows.length) await tx.insert(staffVerificationIdentifiers).values(rows);
      await audit({ action: "staff_verification.created", entityType: "staff_verification", entityId: row!.id, metadata: { userId: account.id, counts, agreed: true }, actorUserId: ctx.user.id, actorType: "staff", tx });
      return { id: row!.id };
    });
  } catch (error) {
    if (error instanceof ActionError) throw error;
    rethrowUnique(error);
  }
}

/** Show or hide a listed team member on the public check (their contacts are kept). */
export async function setStaffVerificationListed(ctx: StaffContext, id: string, listed: boolean): Promise<void> {
  assertCanManage(ctx);
  await db.transaction(async (tx) => {
    const [row] = await tx.update(staffVerifications).set({ isListed: listed, updatedByUserId: ctx.user.id }).where(eq(staffVerifications.id, id)).returning({ id: staffVerifications.id });
    if (!row) throw new ActionError("This entry no longer exists. Refresh the page.", { code: "not_found" });
    await audit({ action: listed ? "staff_verification.shown" : "staff_verification.hidden", entityType: "staff_verification", entityId: id, actorUserId: ctx.user.id, actorType: "staff", tx });
  });
}

/** Remove a team member from the list, with their official contacts. */
export async function removeStaffVerification(ctx: StaffContext, id: string): Promise<void> {
  assertCanManage(ctx);
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(staffVerifications).where(eq(staffVerifications.id, id)).returning({ id: staffVerifications.id, userId: staffVerifications.userId });
    if (!row) throw new ActionError("This entry no longer exists. Refresh the page.", { code: "not_found" });
    await audit({ action: "staff_verification.removed", entityType: "staff_verification", entityId: id, metadata: { userId: row.userId }, actorUserId: ctx.user.id, actorType: "staff", tx });
  });
}

