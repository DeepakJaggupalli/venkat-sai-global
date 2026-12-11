import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { Client } from "pg";

/**
 * Test data for the Sourcing partner trust spec (h2-partner-trust.spec.ts): the seeded partner's public check entry
 * (removed before and after the run), the Recruiter member's code of conduct acceptance (removed so the gate shows),
 * and a partner submission for a People Portal account the spec registers (removed after the run).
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
  if (!url) throw new Error("Set E2E_DATABASE_URL or DATABASE_URL in .env.local for the partner trust spec.");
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

/** Run-unique values: the partner's phone and partner ID, a number nobody owns, and a tag for the report texts. */
export type PartnerRunData = { phone: string; unknownPhone: string; partnerId: string; tag: string };

export function partnerRunData(): PartnerRunData {
  return { phone: `+9196${randomDigits(8)}`, unknownPhone: `+9198${randomDigits(8)}`, partnerId: `VSP${randomAlphanumeric(6)}`, tag: `h2run${Date.now().toString(36)}${randomAlphanumeric(3).toLowerCase()}` };
}

/** Delete the partner's public check entry (its contacts cascade). */
export async function removePartnerCheckEntry(organizationId: string): Promise<void> {
  await withClient((client) => client.query("delete from partner_check_entries where organization_id = $1", [organizationId]));
}

/** Delete the code of conduct acceptances of one member of the partner (test accounts only), so the gate shows again. */
export async function removeConductAcceptance(organizationId: string, email: string): Promise<void> {
  await withClient((client) =>
    client.query("delete from partner_conduct_acceptances where organization_id = $1 and user_id = (select id from users where lower(email) = lower($2))", [organizationId, email]),
  );
}

/**
 * Record that the partner submitted the People Portal account `email` to its assignment (what a real submission
 * leaves behind), so the account counts as "submitted by this partner". Returns the submission id.
 */
export async function addPartnerSubmissionFor(email: string, organizationId: string, assignmentId: string, tag: string): Promise<string> {
  return withClient(async (client) => {
    const profile = await client.query<{ id: string }>(
      "select p.id from candidate_profiles p join users u on u.id = p.user_id where lower(u.email) = lower($1) and p.deleted_at is null",
      [email],
    );
    const candidateId = profile.rows[0]?.id;
    if (!candidateId) throw new Error("The registered account has no candidate profile yet.");
    const row = await client.query<{ id: string }>(
      `insert into partner_submissions (code, assignment_id, partner_organization_id, candidate_id, status, partner_notes)
       values ($1, $2, $3, $4, 'submitted', 'E2E partner trust spec') returning id`,
      [`E2E-${tag.toUpperCase()}`, assignmentId, organizationId, candidateId],
    );
    return row.rows[0]!.id;
  });
}

export async function removePartnerSubmission(id: string): Promise<void> {
  await withClient((client) => client.query("delete from partner_submissions where id = $1", [id]));
}
