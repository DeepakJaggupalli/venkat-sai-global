import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { Client } from "pg";

/**
 * Test data for the family contacts spec (d2-family-contacts.spec.ts). A travelling worker has no account and reaches
 * "Your family" through a private check-in link, which only the check-in task creates; this seeds one departed worker
 * with a day-7 check-in link and removes exactly those rows (and what the spec created for them) afterwards.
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
  if (!url) throw new Error("Set E2E_DATABASE_URL or DATABASE_URL in .env.local to seed the family contacts spec.");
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

/** A read or write on the local test database. */
export async function query<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return withClient(async (client) => (await client.query<T>(sql, params)).rows);
}

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const randomCode = (length: number): string => Array.from({ length }, () => CROCKFORD[Math.floor(Math.random() * CROCKFORD.length)]).join("");
const randomDigits = (length: number): string => Array.from({ length }, () => Math.floor(Math.random() * 10)).join("");

/** A random Indian mobile number in E.164 (+91 9xxxxxxxxx). */
export const indianMobile = (): string => `+919${randomDigits(9)}`;

export type FamilyWorker = {
  cvId: string;
  /** Full name, unique per run ("Ravi Famlye2e…"); the check-in page and the family page show the first name. */
  name: string;
  firstName: string;
  /** E.164 number on the CV. */
  phone: string;
  /** The private check-in link code (12 characters). */
  checkinCode: string;
};

/** A CV that reached "departed" 10 days ago (country UAE) and its day-7 check-in link (status sent, not answered). */
export async function seedFamilyWorker(): Promise<FamilyWorker> {
  const tag = `${Date.now().toString(36)}${randomCode(3).toLowerCase()}`;
  const name = `Ravi Famlye2e${tag}`;
  const phone = indianMobile();
  const checkinCode = randomCode(12);
  return withClient(async (client) => {
    const cv = await client.query<{ id: string }>(
      `insert into cv_submissions (code, name, phone, trade_label, preferred_country_code, status, status_changed_at, consent_to_contact, source_page)
       values ($1, $2, $3, 'Welder', 'AE', 'departed', now() - interval '10 days', true, 'e2e-family-contacts') returning id`,
      [`VSG-CV-E2EF${tag.toUpperCase()}`, name, phone],
    );
    const cvId = cv.rows[0]!.id;
    await client.query("insert into worker_checkins (cv_submission_id, day_mark, code, status, sent_at) values ($1, 7, $2, 'sent', now() - interval '3 days')", [cvId, checkinCode]);
    return { cvId, name, firstName: "Ravi", phone, checkinCode };
  });
}

/** When the seeded worker answered the check-in (null until answered). */
export async function checkinAnsweredAt(worker: FamilyWorker): Promise<Date | null> {
  const [row] = await query<{ answered_at: Date | null }>("select answered_at from worker_checkins where code = $1", [worker.checkinCode]);
  return row?.answered_at ?? null;
}

/** Messages waiting under To send, all workers (what the Command Centre tile counts). */
export async function countFamilyMessagesToSend(): Promise<number> {
  const [row] = await query<{ n: number }>("select count(*)::int as n from worker_family_messages where status = 'to_send'");
  return row?.n ?? 0;
}

/** Status of each message of the seeded worker's contacts, by family name and kind. */
export async function familyMessages(worker: FamilyWorker): Promise<{ name: string; kind: string; status: string; route: string }[]> {
  return query(
    `select c.name, m.kind, m.status, m.route from worker_family_messages m join worker_family_contacts c on c.id = m.contact_id
     where c.cv_submission_id = $1 order by c.slot, m.kind`,
    [worker.cvId],
  );
}

/** Whether the account behind an email has a verified phone number (decides which People Portal state shows). */
export async function hasVerifiedPhone(email: string): Promise<boolean> {
  const [row] = await query<{ verified: boolean }>("select (phone is not null and phone_verified_at is not null) as verified from users where lower(email) = lower($1)", [email]);
  return Boolean(row?.verified);
}

/** Switch a feature off for this test (a row of its own), or back to what it was. */
export async function switchFeature(key: string, on: boolean): Promise<void> {
  if (on) await query("delete from feature_flags where key = $1 and category = 'test'", [key]);
  else await query("insert into feature_flags (key, enabled, name, category) values ($1, false, $1, 'test') on conflict (key) do update set enabled = false", [key]);
}

/**
 * Remove what the spec created: the family's help requests (their timeline rows cascade), the contract answer the
 * check-in may have saved, the check-in link and the CV (family contacts and their messages cascade). Audit and
 * data-access log rows stay (append-only).
 */
export async function cleanupFamilyWorker(worker: FamilyWorker | null): Promise<void> {
  if (!worker) return;
  await withClient(async (client) => {
    await client.query("delete from help_requests where cv_submission_id = $1", [worker.cvId]);
    await client.query("delete from worker_contract_checks where cv_submission_id = $1", [worker.cvId]);
    await client.query("delete from worker_family_contacts where cv_submission_id = $1", [worker.cvId]);
    await client.query("delete from worker_checkins where cv_submission_id = $1", [worker.cvId]);
    await client.query("delete from cv_submissions where id = $1", [worker.cvId]).catch((error: unknown) => {
      console.warn(`Seeded CV ${worker.cvId} was kept: ${error instanceof Error ? error.message : String(error)}`);
    });
  });
}
