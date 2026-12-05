import { indianMobile, query } from "./d2-family-contacts-helpers";

/**
 * Test data for the returning workers spec (e3-returning-workers.spec.ts). A returning worker is a CV journey that
 * reached Departed long ago; making one through Send your CV and every stage move would only test other features, so
 * this seeds the journeys and a draft requirement poster directly and removes exactly those rows afterwards.
 * The database guard (127.0.0.1 / localhost only) is the one in d2-family-contacts-helpers.ts.
 */

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const randomCode = (length: number): string => Array.from({ length }, () => CROCKFORD[Math.floor(Math.random() * CROCKFORD.length)]).join("");

export type SeededCv = { id: string; code: string; name: string; phone: string; trade: string };

export type ReturningData = {
  tag: string;
  /** The trade on the poster and on the two CVs that match it. */
  trade: string;
  /** Departed 300 days ago (UAE); staff record its return. */
  staffWorker: SeededCv;
  /** A newer application of the same number (another trade, so it does not match the poster): "Mark redeployed". */
  newApplication: SeededCv;
  /** Same trade and country as staffWorker, sent today: without the returning order it would be listed first. */
  decoy: SeededCv;
  /** Departed 200 days ago with E2E Employer Co (UAE); the People Portal worker reports through this one. */
  portalWorker: SeededCv;
  /** Draft requirement poster (UAE) for `trade`. */
  posterId: string;
};

async function insertCv(values: { code: string; name: string; phone: string; trade: string; status: string; createdDaysAgo: number; departedDaysAgo: number | null; organizationId?: string | null }): Promise<SeededCv> {
  const [row] = await query<{ id: string }>(
    `insert into cv_submissions (code, name, phone, trade_label, experience_years, preferred_country_code, status, status_changed_at, consent_to_contact, source_page, placed_organization_id, created_at, updated_at)
     values ($1, $2, $3, $4, 5, 'AE', $5, case when $6::int is null then null else now() - make_interval(days => $6::int) end, true, 'e2e-returning-workers', $7,
             now() - make_interval(days => $8::int), now() - make_interval(days => $8::int))
     returning id`,
    [values.code, values.name, values.phone, values.trade, values.status, values.departedDaysAgo, values.organizationId ?? null, values.createdDaysAgo],
  );
  return { id: row!.id, code: values.code, name: values.name, phone: values.phone, trade: values.trade };
}

export async function seedReturningData(employerOrgId: string | null): Promise<ReturningData> {
  const tag = `${Date.now().toString(36)}${randomCode(3).toLowerCase()}`;
  const code = (suffix: string) => `VSG-CV-E2ER${suffix}${tag.toUpperCase()}`;
  const trade = `Returnfitter ${tag}`;
  const staffPhone = indianMobile();
  const staffWorker = await insertCv({ code: code("A"), name: `Ravi Retstaff${tag}`, phone: staffPhone, trade, status: "departed", createdDaysAgo: 400, departedDaysAgo: 300 });
  const newApplication = await insertCv({ code: code("N"), name: `Ravi Retstaff${tag}`, phone: staffPhone, trade: `Returnpainter ${tag}`, status: "received", createdDaysAgo: 2, departedDaysAgo: null });
  const decoy = await insertCv({ code: code("B"), name: `Kiran Retdecoy${tag}`, phone: indianMobile(), trade, status: "received", createdDaysAgo: 0, departedDaysAgo: null });
  const portalWorker = await insertCv({
    code: code("P"),
    name: `Suresh Retportal${tag}`,
    phone: indianMobile(),
    trade: `Returnmason ${tag}`,
    status: "departed",
    createdDaysAgo: 300,
    departedDaysAgo: 200,
    organizationId: employerOrgId,
  });
  const [poster] = await query<{ id: string }>(
    `insert into cms_entries (collection, slug, title, status, data, tags) values ('requirement_posts', $1, $2, 'draft', $3::jsonb, '{}') returning id`,
    [`e2e-returning-${tag}`, `E2E returning workers poster ${tag}`, JSON.stringify({ countryCode: "AE", trades: [{ trade }] })],
  );
  return { tag, trade, staffWorker, newApplication, decoy, portalWorker, posterId: poster!.id };
}

/** Name of an organisation (the employer recorded on a placement, which the worker page must never show). */
export async function organizationName(id: string): Promise<string | null> {
  const [row] = await query<{ name: string }>("select name from organizations where id = $1", [id]);
  return row?.name ?? null;
}

/** Give an account a verified phone number (the People Portal links a placement by it). */
export async function verifyPhoneFor(email: string, phone: string): Promise<void> {
  await query("update users set phone = $2, phone_verified_at = now() where lower(email) = lower($1)", [email, phone]);
}

/** The return saved for a CV (null when there is none). */
export async function returnFor(cvId: string): Promise<{ id: string; status: string; source: string; outcome: string | null; new_cv_submission_id: string | null } | null> {
  const [row] = await query<{ id: string; status: string; source: string; outcome: string | null; new_cv_submission_id: string | null }>(
    "select id, status, source, outcome, new_cv_submission_id from worker_returns where cv_submission_id = $1",
    [cvId],
  );
  return row ?? null;
}

/**
 * Queued "worker back" alerts for one CV code (the dev server runs no task worker, so they stay queued): the in-app
 * dispatch to staff and the business inbox copy.
 */
export async function workerBackAlerts(cvCode: string): Promise<{ type: string; payload: string }[]> {
  return query(
    "select type, payload::text as payload from background_jobs where payload->>'event' = 'returning.worker_back' and payload->'data'->>'code' = $1 order by id",
    [cvCode],
  );
}

/** Logged reveals of a worker's number through the WhatsApp route. */
export async function whatsappReveals(cvId: string): Promise<number> {
  const [row] = await query<{ n: number }>("select count(*)::int as n from data_access_logs where reason = 'Returning worker: WhatsApp' and subject_id = $1", [cvId]);
  return row?.n ?? 0;
}

/**
 * Remove what the spec created: the returns (also cascade with their CV), the queued and sent alerts, the seeded
 * CVs and the poster, and the phone given to the registered account. Audit and data-access rows stay (append-only).
 */
export async function cleanupReturningData(data: ReturningData | null, accountEmail: string | null): Promise<void> {
  if (!data) return;
  const cvs = [data.staffWorker, data.newApplication, data.decoy, data.portalWorker];
  const ids = cvs.map((c) => c.id);
  await query("delete from worker_returns where cv_submission_id = any($1::uuid[]) or new_cv_submission_id = any($1::uuid[])", [ids]);
  const codes = cvs.map((c) => c.code);
  await query("delete from background_jobs where payload->>'event' like 'returning.%' and payload->'data'->>'code' = any($1::text[])", [codes]);
  await query("delete from notifications where event_key like 'returning.%' and data->>'code' = any($1::text[])", [codes]);
  for (const id of ids) {
    await query("delete from cv_submissions where id = $1", [id]).catch((error: unknown) => {
      console.warn(`Seeded CV ${id} was kept: ${error instanceof Error ? error.message : String(error)}`);
    });
  }
  await query("delete from cms_entries where id = $1", [data.posterId]).catch((error: unknown) => {
    console.warn(`Seeded poster ${data.posterId} was kept: ${error instanceof Error ? error.message : String(error)}`);
  });
  if (accountEmail) await query("update users set phone = null, phone_verified_at = null where lower(email) = lower($1)", [accountEmail]);
}
