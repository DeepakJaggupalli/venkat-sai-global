# Referrals (`src/modules/referrals`)

"Refer a friend": anyone (a worker or an agent) gets a personal link at `/refer`; when someone who applied through
the link is placed abroad (their CV submission reaches status `departed`), the referrer's reward is due; staff pay
it and record the payment at `/admin/referrals`.

Tables (`src/db/schema/referrals.ts`): `referrers` (code, name, E.164 phone — one per number, optional email,
status `active | blocked`, ipHash, privacy notice version) and `referral_payouts` (one per CV submission:
amount in minor units + currency chosen by staff, paid by, note). The link between a CV and a referrer is
`cv_submissions.referralCode` = `referrers.code` (upper-case).

**The reward status is derived, never stored** (`deriveRewardStatus`): payout recorded → `paid`; CV `departed` →
`due`; `not_suitable` → `not_eligible`; any other stage → `in_progress`.

## Contract with `/send-cv` (apply flow)

`/r/<CODE>` (`src/app/(public)/r/[code]/route.ts`) checks the code (exists and active), sets the cookie
`REFERRAL_COOKIE` = `vsg_ref` (30 days, httpOnly, SameSite=Lax, Secure in production, path `/`) and redirects to
`/?utm_source=refer_a_friend&utm_medium=whatsapp` (unknown or blocked codes redirect without a cookie). The fixed UTM
tags feed Analytics, Sources; the code never goes in the URL (it names a person).

`/send-cv` reads `?ref=` or the cookie and stores `normaliseReferralCode(value)` on the new CV, then calls
`attributeReferral({ cvSubmissionId, phone, referralCode }, tx)` (`attribute.ts`) inside the same transaction, which
keeps the code only when the CV counts and returns `{ countedCode, outcome }`; the staff `cv.received` alert carries
`countedCode` only. Anything else that writes `cv_submissions.referralCode` must go through `linkCvToReferrer`
(staff, audited), never write the column directly.

## Attribution (`referral_attributions`, layer 43)

One row per CV that arrived with a code (or that staff linked by hand). Outcomes, checked in this order
(`attribution.ts` → `decideReferralOutcome`):

| Outcome | Meaning | Code kept on the CV |
|---|---|---|
| `self_referral` | the CV has the referrer's own number | no |
| `already_known` | another CV with this number already exists (or the same new number was counted through another link at the same moment) | no |
| `monthly_limit` | the referrer already has `referrals.monthly_limit` counted friends this calendar month (office time zone) | no |
| `counted` | everything else | yes |

- Unknown or paused codes, and every code while `site.referrals` is off, are dropped with no row.
- The referrer row is locked (`FOR UPDATE`) for the CV transaction, so parallel CVs cannot pass the monthly limit.
- The friend's number is stored only as `hmacToken(e164, "referral-phone")`. The partial unique index
  `referral_attributions_counted_phone_uq` allows one counted referral per number ever; a counted insert that hits it
  is recorded as `already_known` (`ON CONFLICT DO NOTHING` + a second insert, so the transaction never aborts).
- Only counted CVs keep `cv_submissions.referralCode`, so every existing list, "Check my referrals" and payouts see
  counted friends only. CVs referred before migration 0018 have no row and stay counted through the code.
- Staff `linkCvToReferrer` refuses the referrer's own number and a number already counted on another CV, ignores the
  monthly limit (but counts towards it) and upserts a counted row with `byStaff` and `decidedByUserId`;
  `unlinkCvReferral` deletes the row. Rows go with their CV (cascade).
- Setting `referrals.monthly_limit` (Settings, Referrals; 1 to 100, default 10), read through `monthlyLimit()`
  (`clampMonthlyLimit`).
- Audit `referral.attributed` `{ outcome, referrerId }` (never a number).
- Notification `referral.friend_applied` (category account, in-app) to the People Portal account whose VERIFIED phone
  is the referrer's number, adults only, while `talent.refer_friend` is on, only for counted CVs. No friend name or
  number in the data; link `/talent/refer`.

## Refer a friend for workers (`talent.refer_friend`, needs `site.referrals`)

- `/talent/refer` (People Portal, adults, VERIFIED phone): the personal link with one tap (no form), the friends who
  counted (first name, plain stage, applied date) and the rules. Home card `ReferFriendHomeCard`, menu item
  "Refer a friend" (`nav.referFriend`).
- `/checkin/<code>/refer?lang=` (private, noindex, also needs `ops.worker_checkins`): the same for a placed worker
  from their check-in link; the link is made for the CV's number and name. Card `ReferFriendCheckinCard` on
  `/checkin/<code>`.
- The referrer is the existing one-per-number row (`referrers.source`: `refer_page`, `people_portal`,
  `checkin_link`); an existing row is returned unchanged. Nothing is created on a page load.
- Rate limits: `referral-link:user:<userId>` 10/hour; `referral-link:checkin:<code>` 5/hour and
  `referral-link:ip:<ipHash>` 10/10 min.
- Worker surfaces never show rewards, amounts or reward wording, never a friend's number, trade or documents, and
  never not-counted friends. The share text (worker's language) says applying is free.
- Staff: Referrals has a Not counted tab and tile (`?view=not_counted[&outcome=]`), a Source filter and column and
  "This month n / limit" on Referrers, Source and "Counted this month" in the Referrers download, and a "Referral"
  card on the CV page (`CvReferralCard`: who referred this CV and what it counted for, and this worker's own link).
- Translations: catalogue `worker-refer` (en/hi/te) and `common` `nav.referFriend`. **The Hindi and Telugu
  wording is pending native-speaker review.**
- Known gap (shared infra): nav items and guide sections take one feature key, so the "Refer a friend" menu item
  shows while `talent.refer_friend` is on and `site.referrals` is off (the page then answers 404). The home and
  check-in cards check both switches. A People Portal guide section is left out until nav items and guide sections
  accept `feature: FeatureKey[]` (all must be on); then set `["site.referrals", "talent.refer_friend"]` on both.

## Public API

| File | Exports |
|---|---|
| `schemas.ts` (client-safe) | `REFERRAL_OUTCOME_LABELS`, `NOT_COUNTED_OUTCOMES`, `REFERRER_SOURCE_LABELS`, `REFERRER_SOURCE_VALUES`, `checkinReferralLinkSchema`, `REFERRAL_COOKIE`, `REFERRAL_COOKIE_MAX_AGE_SECONDS`, `REFERRAL_CODE_ALPHABET`, `normaliseReferralCode`, `referralCookie`, `referralLinkPath`, `referralShareText`, `referralWhatsAppShareHref`, `deriveRewardStatus`, `publicReferralStage`, `publicReferredName`, `referrerNamesMatch`, `phoneSearchDigits` (staff search by a number typed as WhatsApp shows it), labels/tones, zod schemas (`referrerLinkSchema`, `referralCheckSchema`, `markReferralPaidSchema`, `linkCvToReferrerSchema`, `referralFiltersSchema`, …) |
| `codes.ts` | `generateReferralCode()` (6 characters, unambiguous alphabet, `crypto.randomInt`) |
| `attribution.ts` (client-safe) | `decideReferralOutcome`, `clampMonthlyLimit`, `MONTHLY_LIMIT_DEFAULT`, `WORKER_REFERRALS_PATH`, `checkinReferralPath`, `workerShareHref`, `toWorkerReferralItem`, types `WorkerReferralView`, `WorkerReferralItem`, `WorkerLinkResult` |
| `attribute.ts` | `attributeReferral` (the /send-cv hook), `referralPhoneHash`, `monthlyLimit`, `countedThisMonth`, `officeMonthStartSql`, `notifyReferrerAccount`. Must not import `@/modules/operations/*` |
| `worker-service.ts` | `getMyWorkerReferralLink(user)`, `getCheckinReferralLink(code, meta)` |
| `worker-queries.ts` | workers: `workerReferralsForPhone`, `getOwnWorkerReferrals`, `getCheckinReferrals`, `workerReferralHomeSummary`; staff (`candidates.manage`): `getCvReferralCard`, `listNotCountedReferrals` |
| `worker-actions.ts` | `getMyReferralLinkAction`, `getCheckinReferralLinkAction` (errors as codes, translated by the form) |
| `i18n.ts` | `referTranslator`, `getReferT`, `shareText`, `shareHref`, label builders for the client components |
| `service.ts` | public: `getReferrerLink`, `lookupMyReferrals`, `findActiveReferrerByCode`, `resolveReferralLanding`, `getReferralRewardText`, `referralShareUrl`; staff (`candidates.manage`, audited): `markReferralPaid`, `undoReferralPayout`, `setReferrerStatus`, `linkCvToReferrer`, `unlinkCvReferral` |
| `queries.ts` | staff (`candidates.manage`): `listReferredCvs`, `listReferrers`, `getReferrerSummary`, `referralSummary`, `listReferredCvsForExport`, `listReferrersForExport`; `countDueReferralRewards()` (no personal data, for dashboards) |

## Rules

- **Never invent a reward.** The public page shows only the wording in the setting `referrals.reward_text`
  (Settings → Referrals); blank shows no amount. Payouts carry the currency staff choose (no default).
- **Privacy.** A referrer sees only first name + last initial, trade, a coarse stage and the reward status of the
  people they referred, after giving the mobile number and the code ("Check my referrals": rate limited per network
  and per code, constant-time number check, one generic error). A number that already has a link gets it back only
  when the typed name has two words of the stored one (see referrerNamesMatch: a guessed surname is not enough).
  Staff see full numbers only with `candidates.view_contact`
  (lists that show them are logged).
- **Candidates never pay.** The referred person pays nothing; the page says so.
- Payout only for a `departed` CV of an active referrer, one per CV; blocked referrers cannot be paid or linked.
  Linking or unlinking a CV is refused once a payment is recorded (undo the payment first).

Tests: `referrals.test.ts`, `attribution.test.ts` and `i18n.test.ts` (pure rules, catalogue parity),
`src/components/referrals/friends-list.test.tsx`, `src/app/admin/referrals/_components/referral-tables.test.tsx`, and
`referrals.integration.test.ts` + `worker.integration.test.ts` (PostgreSQL, see their headers).

## Owner decision pending

The public `/refer` page and the payout bookkeeping support cash rewards (wording from `referrals.reward_text`, blank
by default). The worker pages show no rewards at all. The owner decides whether `/refer` keeps the reward wording
and whether payouts are still recorded (no code change needed either way).

## Docs to add (for the orchestrator)

- **DATA_MODEL**: layer 43 `referral_attributions` (one row per CV that came with a referral code or was linked by
  staff: cv_submission_id unique, referrer_id, phone_hash (keyed hash), outcome counted / self_referral /
  already_known / monthly_limit, by_staff, decided_by_user_id, created_at; cascades with the CV and the referrer);
  `referrers.source` (refer_page / people_portal / checkin_link, default refer_page).
- **SCHEMA_NOTES §12 (0018)**: partial unique `referral_attributions_counted_phone_uq (phone_hash) where outcome =
  'counted'` (race-safe one counted referral per number; services insert with ON CONFLICT DO NOTHING and fall back to
  already_known); checks `phone_hash` 16 to 128 characters and `decided_by_user_id` only with `by_staff`; no
  backfill (the hash needs the server secret), legacy referred CVs count through `referralCode`.
- **ADMIN_GUIDE**: Referrals, Not counted (the three reasons and "Add a referral" to count one by hand); Source
  filter and "This month n / limit"; Settings, Referrals, "Friends counted per referral link each month"; the
  Referral card on a CV page; /send-cv now drops unknown or paused codes and keeps only counted ones, so a
  not-counted CV cannot be marked paid until staff link it by hand.
- **DPDP data map**: referral_attributions holds a keyed hash of the friend's number (no number, no name), kept as long
  as the CV (deleted with it); worker referrers reuse the referrers row (name + number the worker already gave us,
  privacy notice version). Privacy export rows for referral_attributions are a follow-up.

## Follow-ups (not this wave)

- Backup "Source" column on the Referrers sheet (`src/modules/backup/**`).
- Privacy export rows for referral_attributions.
