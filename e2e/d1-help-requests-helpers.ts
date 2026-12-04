import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { Client } from "pg";

/**
 * Test data for the urgent help request spec (d1-help-requests.spec.ts). A departed worker abroad has no account and
 * reaches the help button through a private check-in link, which only the check-in task creates; this seeds one
 * worker and one check-in link directly and removes exactly those rows (and the requests the spec raised) afterwards.
 *
 * Connection: E2E_DATABASE_URL, else DATABASE_URL from the repository's .env.local, and only 127.0.0.1 / localhost
 * (the same guard as support/outbox.ts): this must never write to a shared or production database.
 */

function databaseUrl(): string {
  let url = process.env.E2E_DATABASE_URL;
  if (!url) {
    const file = path.resolve(__dirname, "..", ".env.local");
    if (existsSync(file)) {
      const line = readFileSync(file, "utf8")
        .split(/\r?\n/)
        .find((l) => /^\s*DATABASE_URL\s*=/.test(l));
      url = line?.replace(/^\s*DATABASE_URL\s*=\s*/, "").trim().replace(/^(['"])(.*)\1$/, "$2");
    }
  }
  if (!url) throw new Error("Set E2E_DATABASE_URL or DATABASE_URL in .env.local to seed the help request spec.");
  const host = new URL(url).hostname.toLowerCase();
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing to seed test data on host "${host}" (local databases only).`);
  return url;
}

async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: databaseUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const randomCode = (length: number): string => Array.from({ length }, () => CROCKFORD[Math.floor(Math.random() * CROCKFORD.length)]).join("");
const randomDigits = (length: number): string => Array.from({ length }, () => Math.floor(Math.random() * 10)).join("");

export type SeededWorker = {
  cvId: string;
  /** Full name, unique per run ("Ravi Helpe2e…"); the check-in page greets the first name. */
  name: string;
  firstName: string;
  /** E.164 number on the CV (an Indian mobile). */
  phone: string;
  /** The private check-in link code (12 characters). */
  checkinCode: string;
  /** "E2E Employer Co" when the E2E seed has it, else null. */
  employerName: string | null;
};

/**
 * A CV that reached "departed" 10 days ago (country UAE, placed with E2E Employer Co when it exists) and its day-7
 * check-in link (status sent, not answered).
 */
export async function seedDepartedWorker(): Promise<SeededWorker> {
  const tag = `${Date.now().toString(36)}${randomCode(3).toLowerCase()}`;
  const name = `Ravi Helpe2e${tag}`;
  const phone = `+919${randomDigits(9)}`;
  const checkinCode = randomCode(12);
  return withClient(async (client) => {
    const org = await client.query<{ id: string; name: string }>("select id, name from organizations where name = 'E2E Employer Co' limit 1");
    const employer = org.rows[0] ?? null;
    const cv = await client.query<{ id: string }>(
      `insert into cv_submissions (code, name, phone, trade_label, preferred_country_code, placed_organization_id, status, status_changed_at, consent_to_contact, source_page)
       values ($1, $2, $3, 'Welder', 'AE', $4, 'departed', now() - interval '10 days', true, 'e2e-help-requests') returning id`,
      [`VSG-CV-E2EH${tag.toUpperCase()}`, name, phone, employer?.id ?? null],
    );
    const cvId = cv.rows[0]!.id;
    await client.query("insert into worker_checkins (cv_submission_id, day_mark, code, status, sent_at) values ($1, 7, $2, 'sent', now() - interval '3 days')", [cvId, checkinCode]);
    return { cvId, name, firstName: "Ravi", phone, checkinCode, employerName: employer?.name ?? null };
  });
}

/** The business inbox address the help alerts copy (platform setting, else the code default in src/config/settings.ts). */
export async function businessInboxEmail(): Promise<string> {
  return withClient(async (client) => {
    const row = await client.query<{ value: unknown }>("select value from platform_settings where key = 'notifications.business_inbox_email'");
    const value = row.rows[0]?.value;
    return (typeof value === "string" ? value : "vsweld@gmail.com").trim().toLowerCase();
  });
}

/** The account id of a signed-in test user (by email). */
export async function userIdByEmail(email: string): Promise<string | null> {
  return withClient(async (client) => (await client.query<{ id: string }>("select id from users where lower(email) = lower($1)", [email])).rows[0]?.id ?? null);
}

/** The id of a help request by its code (VSG-HLP-…), for direct links. */
export async function helpRequestIdByCode(code: string): Promise<string> {
  return withClient(async (client) => {
    const row = await client.query<{ id: string }>("select id from help_requests where code = $1", [code]);
    if (!row.rows[0]) throw new Error(`No help request ${code}.`);
    return row.rows[0].id;
  });
}

/**
 * Remove what the spec created: help requests of the seeded worker, and those the test account raised since `since`
 * (their timeline rows cascade), then the seeded check-in link and CV. Audit and data-access log rows stay
 * (append-only). Pending reminder tasks find no request and do nothing.
 */
export async function cleanupHelpRequests(worker: SeededWorker | null, accountUserId: string | null, since: Date): Promise<void> {
  await withClient(async (client) => {
    if (worker) await client.query("delete from help_requests where cv_submission_id = $1", [worker.cvId]);
    if (accountUserId) await client.query("delete from help_requests where requester_user_id = $1 and created_at >= $2", [accountUserId, since]);
    if (!worker) return;
    await client.query("delete from worker_checkins where cv_submission_id = $1", [worker.cvId]);
    // Another feature may have referenced the CV meanwhile (for example a contract check); keep it then.
    await client.query("delete from cv_submissions where id = $1", [worker.cvId]).catch((error: unknown) => {
      console.warn(`Seeded CV ${worker.cvId} was kept: ${error instanceof Error ? error.message : String(error)}`);
    });
  });
}
