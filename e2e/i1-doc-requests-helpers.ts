import { indianMobile, query } from "./d2-family-contacts-helpers";

/**
 * Test data for the document request links spec (i1-doc-requests.spec.ts), made straight in the LOCAL database (the guard
 * in d2-family-contacts-helpers.ts refuses any other host): two website CVs without documents, each with its own random
 * number. The requests, the uploads, the review and the WhatsApp opt-out are made through the screens; the People
 * Portal part asks the seeded adult candidate. Everything is removed here afterwards.
 */

const randomDigits = (length: number): string => Array.from({ length }, () => Math.floor(Math.random() * 10)).join("");
/** Seven digits after the prefix: never one of the six-digit codes the app gives out itself. */
const testCode = (prefix: string): string => `VSG-${prefix}-9${randomDigits(6)}`;
/** The masked copy of a number the opt-out list keeps (maskPhone). */
const masked = (phone: string): string => `${phone.slice(0, 3)} ******${phone.slice(-4)}`;

export type DocCv = { id: string; code: string; name: string; firstName: string; phone: string };

export type DocSeed = {
  /** "D<random>": in both names, so the rows of one run are told apart. */
  tag: string;
  /** Before anything was made (opt-outs and queued notifications of this run are newer). */
  since: Date;
  /** Asked through the screens: Telugu link, uploads, review, stop and new link. */
  cv: DocCv;
  /** Its number goes on the WhatsApp opt-out list (Opt-outs page) before it is asked. */
  optedOut: DocCv;
};

async function insertCv(firstName: string, tag: string): Promise<DocCv> {
  const name = `${firstName} Docreqe2e ${tag}`;
  const code = testCode("CV");
  const phone = indianMobile();
  const [row] = await query<{ id: string }>(
    `insert into cv_submissions (code, name, phone, trade_label, preferred_country_code, consent_to_contact, candidate_notes, source_page)
     values ($1, $2, $3, 'Pipe welder (test)', 'AE', true, 'E2E test CV. Not a real person.', 'e2e-document-requests') returning id`,
    [code, name, phone],
  );
  return { id: row!.id, code, name, firstName, phone };
}

export async function seedDocRequestData(): Promise<DocSeed> {
  const tag = `D${Date.now().toString(36).toUpperCase()}${randomDigits(3)}`;
  const since = new Date(Date.now() - 5_000);
  return { tag, since, cv: await insertCv("Suresh", tag), optedOut: await insertCv("Kiran", tag) };
}

export type RequestRow = { id: string; code: string; status: string; language: string; link_version: number; sent_count: number; first_sent: boolean; opened: boolean };

/** The newest request of a CV or a profile, or null. */
export async function requestOf(subject: { cvId: string } | { candidateId: string }): Promise<RequestRow | null> {
  const [column, id] = "cvId" in subject ? ["cv_submission_id", subject.cvId] : ["candidate_id", subject.candidateId];
  const [row] = await query<RequestRow>(
    `select id, code, status, language, link_version, sent_count, first_sent_at is not null as first_sent, last_opened_at is not null as opened
     from document_requests where ${column} = $1 order by created_at desc limit 1`,
    [id],
  );
  return row ?? null;
}

/** The items of a request in order: kind, title, status, the file waiting or accepted, and the UTC hour of the last upload. */
export async function itemsOf(requestId: string): Promise<{ id: string; kind: string; title: string | null; status: string; file_id: string | null; upload_hour: string | null }[]> {
  return query(
    "select id, kind, title, status, file_id, to_char(uploaded_at at time zone 'UTC', 'YYYY-MM-DD HH24') as upload_hour from document_request_items where request_id = $1 order by position",
    [requestId],
  );
}

/** Documents attached to a CV, by kind. */
export async function cvDocumentKinds(cvId: string): Promise<string[]> {
  const rows = await query<{ kind: string }>("select kind from cv_submission_documents where submission_id = $1 order by kind", [cvId]);
  return rows.map((r) => r.kind);
}

/** Logged reveals of a person's number through the request's WhatsApp route. */
export async function whatsappRevealLogs(subjectId: string): Promise<number> {
  const [row] = await query<{ n: number }>("select count(*)::int as n from data_access_logs where subject_id = $1 and reason = 'Document request: WhatsApp'", [subjectId]);
  return row?.n ?? 0;
}

/** Notification tasks queued for a request (the dev database has no worker, so they stay queued), oldest first. */
export async function queuedNotifications(requestId: string): Promise<{ type: string; payload: string }[]> {
  return query(
    "select type, payload::text as payload from background_jobs where type like 'notifications.dispatch%' and dedupe_key like $1 order by created_at",
    [`%:document_request.%:${requestId}%`],
  );
}

/**
 * Requests of these people go, with uploads nobody accepted (their files are soft-deleted, as the daily task does) and
 * the notification tasks queued for them. Accepted CV documents go with the CV.
 */
async function removeRequests(where: string, params: unknown[]): Promise<void> {
  const rows = await query<{ id: string }>(`select id from document_requests where ${where}`, params);
  if (!rows.length) return;
  const ids = rows.map((r) => r.id);
  await query("update files set deleted_at = now() where deleted_at is null and id in (select file_id from document_request_items where request_id = any($1::uuid[]) and status = 'uploaded')", [ids]);
  for (const id of ids) await query("delete from background_jobs where status = 'queued' and type like 'notifications.dispatch%' and dedupe_key like $1", [`%:document_request.%:${id}%`]);
  await query("delete from document_requests where id = any($1::uuid[])", [ids]);
}

/** Before the run: requests an earlier, interrupted run left on the seeded candidate's profile. */
export async function resetCandidateRequests(candidateId: string): Promise<void> {
  await removeRequests("candidate_id = $1", [candidateId]);
}

/**
 * Remove what the spec made: the requests (items cascade) of both CVs and of the seeded candidate, the files of the
 * documents accepted into the CV, the opt-out added for the second CV, and the two CVs. Audit and data-access log rows
 * stay (append-only). Each step runs on its own, so one failure keeps only those rows.
 */
export async function cleanupDocRequestData(seed: DocSeed | null, candidateId: string): Promise<void> {
  const warn = (what: string) => (error: unknown) => console.warn(`${what} kept: ${error instanceof Error ? error.message : String(error)}`);
  await resetCandidateRequests(candidateId).catch(warn("The candidate's requests"));
  if (!seed) return;
  const cvIds = [seed.cv.id, seed.optedOut.id];
  await removeRequests("cv_submission_id = any($1::uuid[])", [cvIds]).catch(warn("The CV requests"));
  await query("update files set deleted_at = now() where deleted_at is null and id in (select file_id from cv_submission_documents where submission_id = any($1::uuid[]))", [cvIds]).catch(
    warn("Accepted CV files"),
  );
  await query("delete from whatsapp_opt_outs where phone_masked = $1 and created_at >= $2", [masked(seed.optedOut.phone), seed.since]).catch(warn("The opt-out"));
  await query("delete from cv_submissions where id = any($1::uuid[])", [cvIds]).catch(warn("The seeded CVs"));
}
