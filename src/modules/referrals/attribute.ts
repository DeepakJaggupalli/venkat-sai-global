import "server-only";

import { and, count, eq, gte, isNotNull, isNull, ne, sql } from "drizzle-orm";

import type { DbOrTx } from "@/db";
import { candidateProfiles, cvSubmissions, referralAttributions, referrers, users } from "@/db/schema";
import type { ReferralOutcome } from "@/db/schema/referral-attributions";
import { hmacToken } from "@/lib/crypto";
import { env } from "@/lib/env";
import { audit } from "@/modules/audit";
import { candidateIsMinorSql } from "@/modules/candidates/minor-sql";
import { notify } from "@/modules/notifications";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";

import { clampMonthlyLimit, decideReferralOutcome, WORKER_REFERRALS_PATH } from "./attribution";
import { normaliseReferralCode } from "./schemas";

/**
 * Attribution of a CV to the referrer whose code came with it (called by /send-cv inside the CV transaction).
 * Must not import @/modules/operations/* (operations imports this file).
 *
 * Unknown or paused codes, and every code while site.referrals is off, are dropped from the CV. Otherwise one
 * referral_attributions row records the outcome (schemas.ts → decideReferralOutcome); only a counted CV keeps
 * cv_submissions.referralCode, so the referrer lists, "Check my referrals" and payouts see counted friends only.
 * The referrer row is locked for the rest of the transaction, so parallel CVs cannot pass the monthly limit, and the
 * partial unique index on the friend's number hash makes "one counted referral per number" race-safe.
 */

export type AttributionResult = {
  /** The code to keep on the CV and in the staff alert (null unless counted). */
  countedCode: string | null;
  outcome: ReferralOutcome | null;
};

const NONE: AttributionResult = { countedCode: null, outcome: null };

/** Keyed hash of the friend's E.164 number (never displayed, not reversible without the server secret). */
export function referralPhoneHash(phone: string): string {
  return hmacToken(phone, "referral-phone");
}

/** Settings, Referrals: friends counted per referral link each calendar month (1 to 100, default 10). */
export async function monthlyLimit(): Promise<number> {
  return clampMonthlyLimit(await getSetting("referrals.monthly_limit").catch(() => null));
}

/** Start of the current calendar month in the office time zone (env DEFAULT_TIMEZONE), as SQL. */
export function officeMonthStartSql() {
  const zone = env().DEFAULT_TIMEZONE;
  return sql<Date>`(date_trunc('month', now() at time zone ${zone}) at time zone ${zone})`;
}

/** Friends counted for a referrer since the start of the office month (staff links included). */
export async function countedThisMonth(referrerId: string, tx: DbOrTx): Promise<number> {
  const [row] = await tx
    .select({ value: count() })
    .from(referralAttributions)
    .where(and(eq(referralAttributions.referrerId, referrerId), eq(referralAttributions.outcome, "counted"), gte(referralAttributions.createdAt, officeMonthStartSql())));
  return row?.value ?? 0;
}

/** Drop the code from a CV without touching updatedAt (bookkeeping, not a change the candidate made). */
async function clearCode(cvSubmissionId: string, tx: DbOrTx): Promise<void> {
  await tx
    .update(cvSubmissions)
    .set({ referralCode: null, updatedAt: sql`${cvSubmissions.updatedAt}` })
    .where(eq(cvSubmissions.id, cvSubmissionId));
}

/**
 * In-app notice to the People Portal account whose VERIFIED phone is the referrer's number (adults only, while
 * talent.refer_friend is on). No friend name or number in the data.
 */
export async function notifyReferrerAccount(referrerPhone: string, cvSubmissionId: string, tx: DbOrTx): Promise<void> {
  if (!(await featureOn("talent.refer_friend"))) return;
  const [account] = await tx
    .select({ id: users.id, minor: sql<boolean>`coalesce(${candidateIsMinorSql}, false)` })
    .from(users)
    .leftJoin(candidateProfiles, and(eq(candidateProfiles.userId, users.id), isNull(candidateProfiles.deletedAt)))
    .where(and(eq(users.phone, referrerPhone), isNotNull(users.phoneVerifiedAt), eq(users.status, "active")))
    .limit(1);
  if (!account || account.minor) return;
  await notify(
    { event: "referral.friend_applied", recipients: [{ userId: account.id }], link: WORKER_REFERRALS_PATH, dedupeKey: `referral.friend_applied:${cvSubmissionId}` },
    { tx },
  );
}

/**
 * Decide and record what the referral code of a new CV counts for. `tx` is the CV transaction: the CV row exists
 * (with the code as received) and rolls back together with the attribution.
 */
export async function attributeReferral(input: { cvSubmissionId: string; phone: string; referralCode: string | null }, tx: DbOrTx): Promise<AttributionResult> {
  if (!input.referralCode) return NONE;
  const code = normaliseReferralCode(input.referralCode);
  if (!code || !(await featureOn("site.referrals"))) {
    await clearCode(input.cvSubmissionId, tx);
    return NONE;
  }
  const [referrer] = await tx
    .select({ id: referrers.id, code: referrers.code, phone: referrers.phone, status: referrers.status })
    .from(referrers)
    .where(eq(referrers.code, code))
    .for("update")
    .limit(1);
  if (!referrer || referrer.status !== "active") {
    await clearCode(input.cvSubmissionId, tx);
    return NONE;
  }

  const [known] = await tx
    .select({ id: cvSubmissions.id })
    .from(cvSubmissions)
    .where(and(eq(cvSubmissions.phone, input.phone), ne(cvSubmissions.id, input.cvSubmissionId)))
    .limit(1);
  let outcome = decideReferralOutcome({
    selfReferral: referrer.phone === input.phone,
    alreadyKnown: Boolean(known),
    countedThisMonth: await countedThisMonth(referrer.id, tx),
    monthlyLimit: await monthlyLimit(),
  });

  const values = { cvSubmissionId: input.cvSubmissionId, referrerId: referrer.id, phoneHash: referralPhoneHash(input.phone) };
  let [row] = await tx.insert(referralAttributions).values({ ...values, outcome }).onConflictDoNothing().returning({ id: referralAttributions.id });
  if (!row && outcome === "counted") {
    // Another CV with this number was counted at the same moment (the partial unique index): not counted again.
    outcome = "already_known";
    [row] = await tx.insert(referralAttributions).values({ ...values, outcome }).onConflictDoNothing().returning({ id: referralAttributions.id });
  }
  if (!row) {
    // The CV already has a row (never for a new CV): keep what was decided before.
    const [existing] = await tx.select({ outcome: referralAttributions.outcome }).from(referralAttributions).where(eq(referralAttributions.cvSubmissionId, input.cvSubmissionId)).limit(1);
    outcome = existing?.outcome ?? "already_known";
  }

  if (outcome !== "counted") await clearCode(input.cvSubmissionId, tx);
  await audit({ action: "referral.attributed", entityType: "cv_submission", entityId: input.cvSubmissionId, metadata: { outcome, referrerId: referrer.id }, tx });
  if (outcome === "counted") await notifyReferrerAccount(referrer.phone, input.cvSubmissionId, tx);
  return { countedCode: outcome === "counted" ? referrer.code : null, outcome };
}
