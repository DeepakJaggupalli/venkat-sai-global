/**
 * Refer a friend for workers: what happened to each referral code that came with a CV. Layer 43 — after cv_submissions
 * (17), referrals (20) and core (users).
 *
 * One row per CV that arrived through a referral link, or that staff linked to a referrer by hand. Only "counted" CVs
 * keep cv_submissions.referralCode, so the referrer list, "Check my referrals" and payouts see counted friends only.
 * The friend's number is stored only as a keyed hash (hmacToken(E.164, "referral-phone")): one counted referral per
 * number, ever (partial unique index), never the number itself. Rows go with their CV (cascade), so CV retention and
 * erasure cover them. CVs referred before migration 0018 have no row and stay counted through
 * cv_submissions.referralCode.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, pk } from "./_shared";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";
import { referrers } from "./referrals";

/**
 * counted = the friend counts for the referrer · self_referral = the referrer's own number · already_known = we already
 * had a CV for this number · monthly_limit = over referrals.monthly_limit for the referrer that month. Checked in that
 * order.
 */
export const REFERRAL_OUTCOMES = ["counted", "self_referral", "already_known", "monthly_limit"] as const;
export type ReferralOutcome = (typeof REFERRAL_OUTCOMES)[number];

export const referralAttributions = pgTable(
  "referral_attributions",
  {
    id: pk(),
    cvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id, { onDelete: "cascade" }),
    referrerId: uuid()
      .notNull()
      .references(() => referrers.id, { onDelete: "cascade" }),
    /** hmacToken(E.164 number of the friend, "referral-phone"). Never displayed. */
    phoneHash: text().notNull(),
    outcome: text({ enum: REFERRAL_OUTCOMES }).notNull(),
    /** Linked by staff from the Command Centre (the automatic checks are then a staff decision). */
    byStaff: boolean().notNull().default(false),
    decidedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...createdAtOnly,
  },
  (t) => [
    uniqueIndex("referral_attributions_cv_submission_uq").on(t.cvSubmissionId),
    // One counted referral per number, ever (race-safe): a second counted insert fails with 23505 on this name.
    uniqueIndex("referral_attributions_counted_phone_uq").on(t.phoneHash).where(sql`${t.outcome} = 'counted'`),
    index("referral_attributions_referrer_idx").on(t.referrerId, t.outcome, t.createdAt),
    index("referral_attributions_outcome_idx").on(t.outcome, t.createdAt),
    index("referral_attributions_decided_by_idx").on(t.decidedByUserId),
    check("referral_attributions_phone_hash_chk", sql`char_length(${t.phoneHash}) between 16 and 128`),
    check("referral_attributions_staff_chk", sql`${t.byStaff} or ${t.decidedByUserId} is null`),
  ],
);
