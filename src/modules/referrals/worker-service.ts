import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { cvSubmissions, referrers, workerCheckins } from "@/db/schema";
import type { ReferrerSource } from "@/db/schema/referrals";
import { ActionError } from "@/lib/actions";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import type { SessionUser } from "@/modules/identity/session";
import { getSetting } from "@/modules/settings";

import { insertReferrer, referralShareUrl } from "./service";

/**
 * Refer a friend for workers: the personal link of a worker, made with one tap and no form. The referrer is the
 * existing one-per-number row, so the same person gets the same link on /refer, in the People Portal and on their
 * check-in link. People Portal: the account's VERIFIED phone and name. Check-in link: the phone and name of the CV
 * behind the private check-in code (never a number from the form). Nothing is created on a page load.
 *
 * Errors carry stable codes (rate_limited, paused, not_found, verify_phone) that the worker pages translate.
 */

export type WorkerLink = { code: string; url: string };

type ReferrerRow = typeof referrers.$inferSelect;

const CHECKIN_CODE = /^[0-9A-Z]{12}$/;
const NAME_MAX = 120;
/** Same rule as referrers.phone (a CV imported with another format cannot get a link). */
const E164 = /^[+][1-9][0-9]{6,14}$/;
const LINK_ERROR = "We could not create your link. Please try again, or WhatsApp us.";

async function limit(key: string, max: number, windowSeconds: number): Promise<void> {
  if (!(await rateLimit(key, max, windowSeconds)).allowed) throw new ActionError("You tried several times in a short time. Please wait a little.", { code: "rate_limited" });
}

async function byPhone(phone: string): Promise<ReferrerRow | null> {
  const [row] = await db.select().from(referrers).where(eq(referrers.phone, phone)).limit(1);
  return row ?? null;
}

function toLink(row: ReferrerRow): WorkerLink {
  if (row.status !== "active") throw new ActionError("Your referral link is paused. Please WhatsApp or call us.", { code: "paused" });
  return { code: row.code, url: referralShareUrl(row.code) };
}

/**
 * The referrer for a number: the existing row (returned unchanged, whatever page made it) or a new one with the given
 * name and source. A number registered at the same moment (double tap) is read back.
 */
async function linkForNumber(phone: string, rawName: string, source: Exclude<ReferrerSource, "refer_page">, ipHash: string | null): Promise<WorkerLink> {
  const existing = await byPhone(phone);
  if (existing) return toLink(existing);
  if (!E164.test(phone)) throw new ActionError(LINK_ERROR);
  const name = rawName.trim().replace(/\s+/g, " ").slice(0, NAME_MAX).trim();
  if (!name) throw new ActionError(LINK_ERROR);
  const privacyNoticeVersion = await getSetting("privacy.policy_version");
  const created = await insertReferrer({ name, phone, source, ipHash, privacyNoticeVersion });
  if (!created) {
    const again = await byPhone(phone);
    if (again) return toLink(again);
    throw new ActionError(LINK_ERROR);
  }
  await audit({ action: "referrer.created", entityType: "referrer", entityId: created.id, metadata: { source } });
  return toLink(created);
}

/** People Portal: the link for the account's VERIFIED phone (the caller has already refused minors). */
export async function getMyWorkerReferralLink(user: Pick<SessionUser, "id" | "phone" | "phoneVerifiedAt" | "displayName">): Promise<WorkerLink> {
  if (!user.phone || !user.phoneVerifiedAt) throw new ActionError("Verify your mobile number to get your personal link.", { code: "verify_phone" });
  await limit(`referral-link:user:${user.id}`, 10, 60 * 60);
  return linkForNumber(user.phone, user.displayName, "people_portal", null);
}

/** Check-in link: the link for the number on the CV behind a private check-in code. */
export async function getCheckinReferralLink(rawCode: string, meta: { ipHash: string | null }): Promise<WorkerLink> {
  const code = rawCode.trim().toUpperCase();
  if (!CHECKIN_CODE.test(code)) throw new ActionError("This link is not valid any more.", { code: "not_found" });
  if (meta.ipHash) await limit(`referral-link:ip:${meta.ipHash}`, 10, 10 * 60);
  await limit(`referral-link:checkin:${code}`, 5, 60 * 60);
  const [cv] = await db
    .select({ name: cvSubmissions.name, phone: cvSubmissions.phone })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(eq(workerCheckins.code, code))
    .limit(1);
  if (!cv) throw new ActionError("This link is not valid any more.", { code: "not_found" });
  return linkForNumber(cv.phone, cv.name, "checkin_link", meta.ipHash);
}
