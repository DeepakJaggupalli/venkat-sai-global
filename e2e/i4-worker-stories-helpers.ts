import { indianMobile, query } from "./d2-family-contacts-helpers";

/**
 * Test data for the worker stories spec (i4-worker-stories.spec.ts), made straight in the LOCAL database (the guard in
 * d2-family-contacts-helpers.ts refuses any other host). Only placed workers may write a story, so this seeds two CVs
 * at Departed: one with a 30-day check-in link (the worker abroad writes from it, in Telugu) and one whose number the
 * spec gives to a People Portal account it registers (a verified phone links the account to the CV). The stories, the
 * photo and the alerts are made through the screens; cleanupStoryData removes them with the CVs afterwards.
 */

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const randomCode = (length: number): string => Array.from({ length }, () => CROCKFORD[Math.floor(Math.random() * CROCKFORD.length)]).join("");

/** A 48 × 48 JPEG (a colour gradient, 370 bytes): the worker's photo, sent from memory (nothing is written to disk). */
export const STORY_PHOTO = {
  name: "my-photo.jpg",
  mimeType: "image/jpeg",
  buffer: Buffer.from(
    "/9j/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAwADADASIAAhEBAxEB/8QAGAABAQEBAQAAAAAAAAAAAAAAAwECBQT/xAAWEAEBAQAAAAAAAAAAAAAAAAACAGH/xAAWAQEBAQAAAAAAAAAAAAAAAAAFBgf/xAAWEQADAAAAAAAAAAAAAAAAAAAAAgP/2gAMAwEAAhEDEQA/APABOBUiYiesxPQcgExFQJwIqrDcHMgTAWiJgImzDkHOOBOBUCYCo7MZ7ByEZMBUCcCJqw5BzIEwFoiYCKsw3BzjgTkZUCYCorMZ7ByATAVImIirMOQcgExGWgJgImrDkHP/2Q==",
    "base64",
  ),
};

export type StoryWorker = {
  cvId: string;
  cvCode: string;
  /** Full CV name, unique per run: the website shows only the first name or the initials made from it. */
  name: string;
  firstName: string;
  /** The "initials" name style ("R. K. S."). */
  initials: string;
  /** E.164 number on the CV. */
  phone: string;
  trade: string;
  countryCode: string;
};

export type StorySeed = {
  tag: string;
  /** Departed 40 days ago (UAE, Welder) with a 30-day check-in link: writes in Telugu from the link. */
  checkin: StoryWorker & { checkinCode: string };
  /** Departed 60 days ago (Saudi Arabia, Pipe Fitter); its number becomes the People Portal account's verified phone. */
  portal: StoryWorker;
};

async function insertDepartedCv(values: { code: string; name: string; phone: string; trade: string; countryCode: string; departedDaysAgo: number }): Promise<string> {
  const [row] = await query<{ id: string }>(
    `insert into cv_submissions (code, name, phone, trade_label, experience_years, preferred_country_code, status, status_changed_at, consent_to_contact, source_page)
     values ($1, $2, $3, $4, 6, $5, 'departed', now() - make_interval(days => $6::int), true, 'e2e-worker-stories') returning id`,
    [values.code, values.name, values.phone, values.trade, values.countryCode, values.departedDaysAgo],
  );
  return row!.id;
}

export async function seedStoryWorkers(): Promise<StorySeed> {
  const tag = `${Date.now().toString(36)}${randomCode(3).toLowerCase()}`;
  const checkinWorker = { name: `Ravi Kumar Storyc${tag}`, firstName: "Ravi", initials: "R. K. S.", phone: indianMobile(), trade: "Welder", countryCode: "AE" };
  const checkinCvCode = `VSG-CV-E2ESC${tag.toUpperCase()}`;
  const checkinCvId = await insertDepartedCv({ code: checkinCvCode, ...checkinWorker, departedDaysAgo: 40 });
  const checkinCode = randomCode(12);
  await query("insert into worker_checkins (cv_submission_id, day_mark, code, status, sent_at) values ($1, 30, $2, 'sent', now() - interval '10 days')", [checkinCvId, checkinCode]);

  const portalWorker = { name: `Suresh Babu Storyp${tag}`, firstName: "Suresh", initials: "S. B. S.", phone: indianMobile(), trade: "Pipe Fitter", countryCode: "SA" };
  const portalCvCode = `VSG-CV-E2ESP${tag.toUpperCase()}`;
  const portalCvId = await insertDepartedCv({ code: portalCvCode, ...portalWorker, departedDaysAgo: 60 });

  return {
    tag,
    checkin: { cvId: checkinCvId, cvCode: checkinCvCode, ...checkinWorker, checkinCode },
    portal: { cvId: portalCvId, cvCode: portalCvCode, ...portalWorker },
  };
}

export type StoryRow = {
  id: string;
  status: string;
  source: string;
  locale: string;
  name_style: string;
  display_name: string | null;
  author_user_id: string | null;
  trade: string;
  country_code: string | null;
  story: string | null;
  helped: string | null;
  advice: string | null;
  photo_file_id: string | null;
  show_photo: boolean;
  consent_to_publish: boolean;
  consent_version: string;
  edit_kind: string | null;
  original_text: { story: string; helped: string | null; advice: string | null } | null;
  proposed_text: { story: string; helped: string | null; advice: string | null } | null;
  proposal_outcome: string | null;
  on_stories_page: boolean;
  on_trade_page: boolean;
  trade_slug: string | null;
  on_country_page: boolean;
  published_at: Date | null;
  withdrawn_at: Date | null;
};

/** The latest story of a CV (any status), or null. */
export async function storyOfCv(cvId: string): Promise<StoryRow | null> {
  const [row] = await query<StoryRow>("select * from worker_stories where cv_submission_id = $1 order by created_at desc limit 1", [cvId]);
  return row ?? null;
}

/** A stored file (the story photo): purpose, visibility and whether it was deleted. */
export async function fileRow(id: string): Promise<{ purpose: string; visibility: string; deleted_at: Date | null } | null> {
  const [row] = await query<{ purpose: string; visibility: string; deleted_at: Date | null }>("select purpose, visibility, deleted_at from files where id = $1", [id]);
  return row ?? null;
}

/** Story photo files stored for a CV (the upload records the CV in the file's metadata). */
export async function photoFilesOfCv(cvId: string): Promise<{ id: string; deleted_at: Date | null }[]> {
  return query("select id, deleted_at from files where purpose = 'worker_story_photo' and metadata->>'cvSubmissionId' = $1", [cvId]);
}

/**
 * Notification tasks queued for a story (the dev server runs no task worker, so they stay queued): the dedupe key
 * starts with `notify:` (to the worker's account) or `notify-staff:` (to everyone with the permission).
 */
export async function queuedNotifications(dedupePrefix: string): Promise<{ type: string; dedupe_key: string; payload: string }[]> {
  return query("select type, dedupe_key, payload::text as payload from background_jobs where dedupe_key like $1 order by created_at", [`${dedupePrefix}%`]);
}

/** The account's "show my story" consent records (granted, then withdrawn), oldest first. */
export async function storyConsents(userId: string): Promise<{ granted: boolean; policy_version: string | null; context_id: string | null }[]> {
  return query("select granted, policy_version, context_id from consent_records where user_id = $1 and purpose = 'testimonial_publication' order by created_at, id", [userId]);
}

/** Logged reveals of a worker's number through the story WhatsApp route. */
export async function whatsappReveals(cvId: string): Promise<number> {
  const [row] = await query<{ n: number }>("select count(*)::int as n from data_access_logs where reason = 'Worker story: WhatsApp' and subject_id = $1", [cvId]);
  return row?.n ?? 0;
}

/** The switch's own row in feature_flags (null: none, so its default applies). */
export async function switchRow(key: string): Promise<{ enabled: boolean } | null> {
  const [row] = await query<{ enabled: boolean }>("select enabled from feature_flags where key = $1", [key]);
  return row ?? null;
}

/** Switch a feature on or off in the local database (the same rows as E:/VenkatSaiGlobal-work/tmp/local-flag.mjs). */
export async function setSwitch(key: string, on: boolean): Promise<void> {
  await query(
    "insert into feature_flags (key, enabled, name, category) values ($1, $2, $1, 'test') on conflict (key) do update set enabled = excluded.enabled",
    [key, on],
  );
}

/** Put a switch back as it was before the spec (no row: remove the spec's row, so the default applies again). */
export async function restoreSwitch(key: string, original: { enabled: boolean } | null): Promise<void> {
  if (original) await query("update feature_flags set enabled = $2 where key = $1", [key, original.enabled]);
  else await query("delete from feature_flags where key = $1", [key]);
}

/**
 * Remove what the spec made: the queued alerts of its stories, the story photos (soft-deleted, so files.purge removes
 * the bytes), the stories, the check-in link and the CVs, and the People Portal account it registered (only its
 * phone is cleared if the account cannot be deleted). Audit, consent and data-access rows stay (append-only). Each
 * step runs on its own, so one failure keeps only that row.
 */
export async function cleanupStoryData(seed: StorySeed | null, account: { userId: string } | null): Promise<void> {
  const warn = (what: string) => (error: unknown) => console.warn(`${what} kept: ${error instanceof Error ? error.message : String(error)}`);
  if (seed) {
    const cvIds = [seed.checkin.cvId, seed.portal.cvId];
    const stories = await query<{ id: string }>("select id from worker_stories where cv_submission_id = any($1::uuid[])", [cvIds]);
    for (const { id } of stories) {
      await query("delete from background_jobs where dedupe_key like $1 or dedupe_key like $2", [`notify%:story-%:${id}`, `notify%:story-%:${id}:%`]).catch(warn("Story alerts"));
    }
    await query("update files set deleted_at = now() where purpose = 'worker_story_photo' and deleted_at is null and metadata->>'cvSubmissionId' = any($1::text[])", [cvIds]).catch(
      warn("Story photos"),
    );
    await query("delete from worker_stories where cv_submission_id = any($1::uuid[])", [cvIds]).catch(warn("Stories"));
    await query("delete from worker_checkins where cv_submission_id = any($1::uuid[])", [cvIds]).catch(warn("Check-in link"));
    for (const id of cvIds) await query("delete from cv_submissions where id = $1", [id]).catch(warn(`CV ${id}`));
  }
  if (account) {
    await query("update users set phone = null, phone_verified_at = null where id = $1", [account.userId]).catch(warn("Account phone"));
    await query("delete from candidate_profiles where user_id = $1", [account.userId]).catch(warn("Candidate profile"));
    await query("delete from users where id = $1", [account.userId]).catch(warn("Account"));
  }
}
