import "server-only";

import { count, desc, eq, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { cvSubmissions, users, whatsappOptOuts } from "@/db/schema";
import type { WhatsappOptOutReason, WhatsappOptOutScope } from "@/db/schema/whatsapp-messages";
import { ActionError } from "@/lib/actions";
import { maskPhone } from "@/lib/format";
import { paginated, type Paginated } from "@/lib/http";
import { audit } from "@/modules/audit";
import type { StaffContext } from "@/modules/identity/authz";

import { assertCan } from "./guard";
import { e164Of, phoneHashOf } from "./opt-outs";
import { BATCH_PERMISSIONS, OPT_OUT_PAGE_SIZE } from "./rules";
import type { OptOutCvInput, OptOutPhoneInput } from "./schemas";

/**
 * Writes to the opt-out list (whatsapp_opt_outs) and the staff list. Only the hash and a masked number are kept; the
 * number staff type is never stored, echoed back or put in the audit (metadata: scope, reason, masked number).
 */

export type OptOutWrite = { phoneHash: string; phoneMasked: string; scope: WhatsappOptOutScope; reason: WhatsappOptOutReason };

/**
 * Add a number to the list, or widen its entry. An entry for everything is never narrowed to job alerts only (a later
 * "job alerts" STOP leaves it as it is). Audited as whatsapp_opt_out.added when something changed.
 */
export async function addOptOut(actorUserId: string | null, input: OptOutWrite, tx: DbOrTx = db): Promise<{ id: string; scope: WhatsappOptOutScope; changed: boolean }> {
  const [row] = await tx
    .insert(whatsappOptOuts)
    .values({ ...input, recordedByUserId: actorUserId })
    .onConflictDoUpdate({
      target: whatsappOptOuts.phoneHash,
      set: { scope: sql`excluded.scope`, reason: sql`excluded.reason`, phoneMasked: sql`excluded.phone_masked`, recordedByUserId: sql`excluded.recorded_by_user_id`, updatedAt: new Date() },
      setWhere: sql`not (${whatsappOptOuts.scope} = 'all' and excluded.scope = 'job_alerts')`,
    })
    .returning({ id: whatsappOptOuts.id, scope: whatsappOptOuts.scope });
  if (!row) {
    const [kept] = await tx.select({ id: whatsappOptOuts.id, scope: whatsappOptOuts.scope }).from(whatsappOptOuts).where(eq(whatsappOptOuts.phoneHash, input.phoneHash)).limit(1);
    return { id: kept!.id, scope: kept!.scope, changed: false };
  }
  await audit({
    action: "whatsapp_opt_out.added",
    entityType: "whatsapp_opt_out",
    entityId: row.id,
    actorUserId,
    metadata: { scope: row.scope, reason: input.reason, masked: input.phoneMasked },
    tx,
  });
  return { id: row.id, scope: row.scope, changed: true };
}

/** The write for a number (E.164): its hash and masked form. Null when the number cannot be read. */
export function optOutWriteFor(phone: string, scope: WhatsappOptOutScope, reason: WhatsappOptOutReason): OptOutWrite | null {
  const e164 = e164Of(phone);
  const hash = phoneHashOf(e164);
  if (!e164 || !hash) return null;
  return { phoneHash: hash, phoneMasked: maskPhone(e164), scope, reason };
}

/** Staff type a number (Opt-outs page). */
export async function addOptOutForPhone(ctx: StaffContext, input: OptOutPhoneInput): Promise<{ scope: WhatsappOptOutScope }> {
  assertCan(ctx, BATCH_PERMISSIONS);
  const write = optOutWriteFor(input.phone, input.scope, input.reason);
  if (!write) throw new ActionError("Enter a valid phone number with country code.", { fieldErrors: { phone: ["Enter a valid phone number with country code"] } });
  const { scope } = await addOptOut(ctx.user.id, write);
  return { scope };
}

/** From the CV page card: the CV's number is read here and never returned. */
export async function addOptOutForCv(ctx: StaffContext, input: OptOutCvInput): Promise<{ scope: WhatsappOptOutScope }> {
  assertCan(ctx, BATCH_PERMISSIONS);
  const [cv] = await db.select({ phone: cvSubmissions.phone }).from(cvSubmissions).where(eq(cvSubmissions.id, input.cvSubmissionId)).limit(1);
  if (!cv) throw new ActionError("This CV could not be found.", { code: "not_found" });
  const write = optOutWriteFor(cv.phone, input.scope, input.reason);
  if (!write) throw new ActionError("This CV has no phone number we can use.", { code: "invalid_state" });
  const { scope } = await addOptOut(ctx.user.id, write);
  return { scope };
}

/** Only for a person who asked to hear from us again. Audited as whatsapp_opt_out.removed. */
export async function removeOptOut(ctx: StaffContext, id: string): Promise<void> {
  assertCan(ctx, BATCH_PERMISSIONS);
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(whatsappOptOuts).where(eq(whatsappOptOuts.id, id)).returning();
    if (!row) throw new ActionError("This opt-out could not be found. It may already be removed.", { code: "not_found" });
    await audit({
      action: "whatsapp_opt_out.removed",
      entityType: "whatsapp_opt_out",
      entityId: row.id,
      actorUserId: ctx.user.id,
      metadata: { scope: row.scope, reason: row.reason, masked: row.phoneMasked },
      tx,
    });
  });
}

export type OptOutListItem = {
  id: string;
  phoneMasked: string;
  scope: WhatsappOptOutScope;
  reason: WhatsappOptOutReason;
  createdAt: Date;
  updatedAt: Date;
  recordedByName: string | null;
};

/** The Opt-outs page, newest change first (masked numbers only). */
export async function listOptOuts(ctx: StaffContext, page: number): Promise<Paginated<OptOutListItem>> {
  assertCan(ctx, BATCH_PERMISSIONS);
  const q = { page, pageSize: OPT_OUT_PAGE_SIZE, offset: (page - 1) * OPT_OUT_PAGE_SIZE };
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: whatsappOptOuts.id,
        phoneMasked: whatsappOptOuts.phoneMasked,
        scope: whatsappOptOuts.scope,
        reason: whatsappOptOuts.reason,
        createdAt: whatsappOptOuts.createdAt,
        updatedAt: whatsappOptOuts.updatedAt,
        recordedByName: users.displayName,
      })
      .from(whatsappOptOuts)
      .leftJoin(users, eq(users.id, whatsappOptOuts.recordedByUserId))
      .orderBy(desc(whatsappOptOuts.updatedAt), desc(whatsappOptOuts.id))
      .limit(q.pageSize)
      .offset(q.offset),
    db.select({ value: count() }).from(whatsappOptOuts),
  ]);
  return paginated(rows, totals[0]?.value ?? 0, q);
}
