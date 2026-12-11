import "server-only";

import { inArray, or, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { users, whatsappOptOuts } from "@/db/schema";
import type { WhatsappOptOutReason, WhatsappOptOutScope, WhatsappTemplatePurpose } from "@/db/schema/whatsapp-messages";
import { hmacToken } from "@/lib/crypto";
import { normalizePhone } from "@/lib/validation";

/**
 * Who must not get WhatsApp messages from staff tools (read side). Imports only @/db, @/db/schema and @/lib/*, so any
 * module (CV matching, salary checks) can import it without an import cycle. Writes live in opt-out-service.ts.
 *
 * Two sources, both honoured even while the send-to-many switch is off:
 *   - the opt-out list (whatsapp_opt_outs), keyed by phone hash: "all" or "job_alerts";
 *   - People Portal accounts with that number: the latest whatsapp_updates consent withdrawn → "all"; WhatsApp job
 *     alerts turned off in notification preferences → "job_alerts".
 */

/** hmacToken purpose of WhatsApp phone hashes (keyed with SESSION_SECRET, like the passport blind index). */
export const WHATSAPP_PHONE_HASH_PURPOSE = "whatsapp-phone";

/** E.164 form of a number, or null when it cannot be read as a valid number. */
export function e164Of(phone: string | null | undefined): string | null {
  return phone?.trim() ? normalizePhone(phone) : null;
}

/** Hash of a number for opt-outs, duplicates and the contact history (the number itself is never stored). */
export function phoneHashOf(phone: string | null | undefined): string | null {
  const e164 = e164Of(phone);
  return e164 ? hmacToken(e164, WHATSAPP_PHONE_HASH_PURPOSE) : null;
}

/** The widest of two scopes. */
export function widerScope(a: WhatsappOptOutScope | null | undefined, b: WhatsappOptOutScope | null | undefined): WhatsappOptOutScope | null {
  if (a === "all" || b === "all") return "all";
  return a ?? b ?? null;
}

/** "all" blocks every message; "job_alerts" blocks job alerts only. */
export function scopeBlocks(scope: WhatsappOptOutScope | null | undefined, purpose: WhatsappTemplatePurpose): boolean {
  return scope === "all" || (scope === "job_alerts" && purpose === "job_alert");
}

export type OptOutEntry = { id: string; scope: WhatsappOptOutScope; reason: WhatsappOptOutReason };

/** Opt-out list entries for these hashes. */
export async function optOutsForHashes(hashes: readonly string[], tx: DbOrTx = db): Promise<Map<string, OptOutEntry>> {
  const unique = [...new Set(hashes)];
  if (!unique.length) return new Map();
  const rows = await tx
    .select({ id: whatsappOptOuts.id, phoneHash: whatsappOptOuts.phoneHash, scope: whatsappOptOuts.scope, reason: whatsappOptOuts.reason })
    .from(whatsappOptOuts)
    .where(inArray(whatsappOptOuts.phoneHash, unique));
  return new Map(rows.map((r) => [r.phoneHash, { id: r.id, scope: r.scope, reason: r.reason }]));
}

export type AccountBlocks = { byUser: Map<string, WhatsappOptOutScope>; byPhone: Map<string, WhatsappOptOutScope> };

/**
 * WhatsApp choices of People Portal accounts, found by user id or by mobile number (E.164). Accounts with no choice
 * recorded are not listed: the CV and booking forms already ask for consent to be contacted on WhatsApp.
 */
export async function accountBlocks(input: { userIds: readonly string[]; phones: readonly string[] }, tx: DbOrTx = db): Promise<AccountBlocks> {
  const userIds = [...new Set(input.userIds)];
  const phones = [...new Set(input.phones)];
  const out: AccountBlocks = { byUser: new Map(), byPhone: new Map() };
  if (!userIds.length && !phones.length) return out;
  // Drizzle leaves columns in the select list of a one-table query unqualified ("id"), which inside these subqueries
  // would mean the subquery's own id: name the outer users row explicitly.
  const rows = await tx
    .select({
      id: users.id,
      phone: users.phone,
      consent: sql<boolean | null>`(select c.granted from consent_records c where c.user_id = "users"."id" and c.purpose = 'whatsapp_updates' order by c.created_at desc limit 1)`,
      alertsOff: sql<boolean>`exists (select 1 from notification_preferences p where p.user_id = "users"."id" and p.category = 'job_alerts' and p.channel = 'whatsapp' and not p.enabled)`,
    })
    .from(users)
    .where(or(userIds.length ? inArray(users.id, userIds) : undefined, phones.length ? inArray(users.phone, phones) : undefined));
  for (const r of rows) {
    const scope: WhatsappOptOutScope | null = r.consent === false ? "all" : r.alertsOff ? "job_alerts" : null;
    if (!scope) continue;
    out.byUser.set(r.id, scope);
    if (r.phone) out.byPhone.set(r.phone, widerScope(out.byPhone.get(r.phone), scope) ?? scope);
  }
  return out;
}

/** The widest block on one number: the opt-out list and any account with that number. */
export async function optOutScopeOf(phone: string, tx: DbOrTx = db): Promise<WhatsappOptOutScope | null> {
  const e164 = e164Of(phone);
  if (!e164) return null;
  const hash = hmacToken(e164, WHATSAPP_PHONE_HASH_PURPOSE);
  const [list, accounts] = await Promise.all([optOutsForHashes([hash], tx), accountBlocks({ userIds: [], phones: [e164] }, tx)]);
  return widerScope(list.get(hash)?.scope, accounts.byPhone.get(e164));
}

/**
 * True when this number must not get a WhatsApp message for this purpose: "update" (the person's own application,
 * booking, travel or welfare) or "job_alert" (a new opening). For CV matching and other features' one-tap buttons.
 */
export async function whatsappOptedOut(phone: string, purpose: WhatsappTemplatePurpose): Promise<boolean> {
  return scopeBlocks(await optOutScopeOf(phone), purpose);
}
