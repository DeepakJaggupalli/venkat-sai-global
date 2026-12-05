import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { Client } from "pg";

/**
 * Test data for the Verify our staff spec (e1-verify-staff.spec.ts): the seeded staff account the spec lists, the
 * entry it adds (removed before and after the run, in case an earlier run stopped half-way) and the fake job reports it
 * sends (found by the run-unique numbers in their subject or first message).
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
  if (!url) throw new Error("Set E2E_DATABASE_URL or DATABASE_URL in .env.local for the Verify our staff spec.");
  const host = new URL(url).hostname.toLowerCase();
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing to touch test data on host "${host}" (local databases only).`);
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

const ALPHANUMERIC = "ABCDEFGHJKMNPQRSTUVWXYZ0123456789";
const randomDigits = (length: number): string => Array.from({ length }, () => Math.floor(Math.random() * 10)).join("");
const randomAlphanumeric = (length: number): string => Array.from({ length }, () => ALPHANUMERIC[Math.floor(Math.random() * ALPHANUMERIC.length)]).join("");

/** Run-unique contacts: an Indian mobile for the team member, another that nobody owns, a staff ID card number and an email. */
export type RunContacts = { phone: string; unknownPhone: string; staffId: string; email: string };

export function runContacts(): RunContacts {
  const tag = `${Date.now().toString(36)}${randomAlphanumeric(3).toLowerCase()}`;
  return { phone: `+9197${randomDigits(8)}`, unknownPhone: `+9198${randomDigits(8)}`, staffId: `E2E${randomAlphanumeric(6)}`, email: `ravi.${tag}@e2e-staff.test` };
}

/** A seeded account by email: id and the display name the staff picker lists. */
export async function accountByEmail(email: string): Promise<{ id: string; displayName: string } | null> {
  return withClient(async (client) => {
    const row = await client.query<{ id: string; display_name: string }>("select id, display_name from users where lower(email) = lower($1)", [email]);
    return row.rows[0] ? { id: row.rows[0].id, displayName: row.rows[0].display_name } : null;
  });
}

/** Delete the Verify our staff entry of an account (its contacts cascade). */
export async function removeStaffEntry(userId: string): Promise<void> {
  await withClient((client) => client.query("delete from staff_verifications where user_id = $1", [userId]));
}

/**
 * Whether the published navigation saved in Content lists /verify-staff in its footer: null when no footer was saved
 * (the code default, which lists it, is shown). A saved footer only gets the link once staff add it in Content.
 */
export async function savedFooterListsVerifyStaff(): Promise<boolean | null> {
  return withClient(async (client) => {
    const row = await client.query<{ footer: unknown }>("select data->'footerColumns' as footer from cms_entries where collection = 'navigation' and locale = 'en' and status = 'published' limit 1");
    const footer = row.rows[0]?.footer;
    if (!Array.isArray(footer) || footer.length === 0) return null;
    return JSON.stringify(footer).includes('"/verify-staff"');
  });
}

/**
 * Remove the fake job reports this run sent (subject or first message mentions one of `markers`): their screenshots are
 * marked deleted, the tickets go (messages cascade). Audit rows stay (append-only).
 */
export async function cleanupFraudReports(markers: string[]): Promise<void> {
  if (!markers.length) return;
  await withClient(async (client) => {
    const patterns = markers.map((m) => `%${m}%`);
    const tickets = await client.query<{ id: string }>(
      `select distinct t.id from support_tickets t left join ticket_messages m on m.ticket_id = t.id
       where t.category = 'fraud_report' and (t.subject ilike any($1) or m.body ilike any($1))`,
      [patterns],
    );
    const ids = tickets.rows.map((r) => r.id);
    if (!ids.length) return;
    await client.query("update files set deleted_at = now() where deleted_at is null and id in (select unnest(attachment_file_ids) from ticket_messages where ticket_id = any($1))", [ids]);
    await client.query("delete from support_tickets where id = any($1)", [ids]);
  });
}
