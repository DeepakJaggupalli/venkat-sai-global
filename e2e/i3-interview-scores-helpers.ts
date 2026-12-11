import { indianMobile, query } from "./d2-family-contacts-helpers";
import { officeToday } from "./h1-walkin-queue-helpers";

/**
 * Test data for the interviewer score sheets spec (i3-interview-scores.spec.ts), made straight in the LOCAL database
 * (the guard in d2-family-contacts-helpers.ts refuses any other host): a requirement of the seeded "E2E Employer Co"
 * with a contact number, and one interview day TODAY (office time zone) for it with four individual bookings and one
 * group booking (a travel agency, three seats) booked second. The first person also sent a CV from the same number
 * under the same name, so a Selected decision can move that CV. The score sheet, its scores and everything else are
 * made through the screens and removed here afterwards with the day.
 */

const randomDigits = (length: number): string => Array.from({ length }, () => Math.floor(Math.random() * 10)).join("");
/** Seven digits after the prefix: never one of the six-digit codes the app gives out itself. */
const testCode = (prefix: string): string => `VSG-${prefix}-9${randomDigits(6)}`;

export const EMPLOYER_NAME = "E2E Employer Co";
/** On the first person's booking: staff only, never on the employer's pages. */
export const STAFF_NOTE = "E2E staff note: asked for night shifts";

export type ScorePerson = { id: string; code: string; name: string; phone: string; email: string | null };

export type ScoreSeed = {
  /** "S<random>": in every name, title and venue, so the rows of one run are told apart. */
  tag: string;
  today: string;
  requirement: { id: string; code: string; title: string; contactPhone: string };
  slot: { id: string; code: string; title: string; venue: string; trade: string };
  /** The individual bookings in booking order: Candidate 1 to 4 on the sheet. */
  people: [ScorePerson, ScorePerson, ScorePerson, ScorePerson];
  /** The travel agency's booking (three seats): never on the employer's sheet. */
  group: ScorePerson & { organizationName: string };
  /** The CV the first person sent (same number, same name). */
  cv: { id: string; code: string };
};

async function insertBooking(
  slotId: string,
  person: { name: string; trade: string; minutesAgo: number; email?: string; notes?: string; organizationName?: string; seats?: number },
): Promise<ScorePerson> {
  const code = testCode("BKG");
  const phone = indianMobile();
  const [row] = await query<{ id: string }>(
    `insert into slot_bookings (code, slot_id, name, phone, email, trade, organization_name, seats, status, notes, consent_to_contact, source, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, 'booked', $9, true, 'staff', now() - make_interval(mins => $10), now() - make_interval(mins => $10)) returning id`,
    [code, slotId, person.name, phone, person.email ?? null, person.trade, person.organizationName ?? null, person.seats ?? 1, person.notes ?? null, person.minutesAgo],
  );
  return { id: row!.id, code, name: person.name, phone, email: person.email ?? null };
}

export async function seedScoreData(employerOrgId: string): Promise<ScoreSeed> {
  const tag = `S${Date.now().toString(36).toUpperCase()}${randomDigits(3)}`;
  const today = officeToday();
  const trade = "Pipe fitter";

  const requirement = { code: testCode("REQ"), title: `E2E Pipe fitters for the refinery ${tag}`, contactPhone: indianMobile() };
  const [req] = await query<{ id: string }>(
    `insert into requirement_requests (code, organization_id, source, kind, title, organization_name, contact_name, contact_phone, total_positions, benefits, attachment_file_ids, status, submitted_at, approved_at)
     values ($1, $2, 'staff_entry', 'bulk', $3, $4, 'E2E Hiring Contact', $5, 4, '{}', '{}', 'approved', now(), now()) returning id`,
    [requirement.code, employerOrgId, requirement.title, EMPLOYER_NAME, requirement.contactPhone],
  );

  const slot = { code: testCode("SLT"), title: `E2E Score day ${tag}`, venue: `E2E Score hall ${tag}, Visakhapatnam`, trade };
  const [slotRow] = await query<{ id: string }>(
    `insert into booking_slots (code, kind, title, trade, date, start_time, end_time, venue, capacity, booked_seats, status, employer_name, country_code, requirement_id)
     values ($1, 'interview', $2, $3, $4, '09:00', '17:00', $5, 20, 7, 'open', $6, 'SA', $7) returning id`,
    [slot.code, slot.title, trade, today, slot.venue, EMPLOYER_NAME, req!.id],
  );
  const slotId = slotRow!.id;

  // Booking order decides the "Candidate N" numbers: the group booking (second) gets none.
  const first = await insertBooking(slotId, { name: `E2E Arjun Score ${tag}`, trade, minutesAgo: 50, notes: STAFF_NOTE });
  const group = await insertBooking(slotId, { name: `E2E Group Contact ${tag}`, trade, minutesAgo: 40, organizationName: `E2E Group Travels ${tag}`, seats: 3 });
  const second = await insertBooking(slotId, { name: `E2E Bala Score ${tag}`, trade, minutesAgo: 30, email: `e2e-bala-${tag.toLowerCase()}@example.test` });
  const third = await insertBooking(slotId, { name: `E2E Chandra Score ${tag}`, trade, minutesAgo: 20 });
  const fourth = await insertBooking(slotId, { name: `E2E Devi Score ${tag}`, trade, minutesAgo: 10 });

  const cvCode = testCode("CV");
  const [cv] = await query<{ id: string }>(
    `insert into cv_submissions (code, name, phone, trade_label, status, consent_to_contact, source)
     values ($1, $2, $3, $4, 'received', true, 'website') returning id`,
    [cvCode, first.name, first.phone, trade],
  );

  return {
    tag,
    today,
    requirement: { id: req!.id, ...requirement },
    slot: { id: slotId, ...slot },
    people: [first, second, third, fourth],
    group: { ...group, organizationName: `E2E Group Travels ${tag}` },
    cv: { id: cv!.id, code: cvCode },
  };
}

/** The day's score sheet id (made through the screens), or null. */
export async function sheetIdOf(slotId: string): Promise<string | null> {
  const [row] = await query<{ id: string }>("select id from interview_score_sheets where slot_id = $1", [slotId]);
  return row?.id ?? null;
}

/** The booking's result (selected, waitlisted, not_selected) and status. */
export async function bookingResult(id: string): Promise<{ outcome: string | null; status: string } | null> {
  const [row] = await query<{ outcome: string | null; status: string }>("select outcome, status from slot_bookings where id = $1", [id]);
  return row ?? null;
}

/** The CV submission's stage. */
export async function cvStatus(id: string): Promise<string | null> {
  const [row] = await query<{ status: string }>("select status from cv_submissions where id = $1", [id]);
  return row?.status ?? null;
}

/**
 * The interview_scores.submitted alerts queued for the sheet (payloads), oldest first: to named staff
 * (`notify:`) or, when none of them is active, to everyone with the permission (`notify-staff:`).
 */
export async function queuedAlerts(sheetId: string): Promise<Record<string, unknown>[]> {
  const rows = await query<{ payload: Record<string, unknown> }>(
    "select payload from background_jobs where type = 'notifications.dispatch' and dedupe_key like $1 order by created_at",
    [`notify%:interview-scores-submitted:${sheetId}:%`],
  );
  return rows.map((r) => r.payload);
}

/** How many data-access log rows say a booking's filled score sheet was printed. */
export async function printedLogs(bookingId: string): Promise<number> {
  const [row] = await query<{ n: number }>("select count(*)::int as n from data_access_logs where subject_id = $1 and reason = 'Interview score sheets (printed)'", [bookingId]);
  return row?.n ?? 0;
}

/** Whether a switch is on in the local database (no row: its default, on for the score sheets). */
export async function featureEnabled(key: string): Promise<boolean> {
  const [row] = await query<{ enabled: boolean }>("select enabled from feature_flags where key = $1", [key]);
  return row ? row.enabled : true;
}

/** Safety net after the switch test: back on, whichever way it was switched off (the Modules page or a test row). */
export async function ensureFeatureOn(key: string): Promise<void> {
  await query("delete from feature_flags where key = $1 and category = 'test'", [key]);
  await query("update feature_flags set enabled = true where key = $1 and enabled = false", [key]);
}

/**
 * Remove what the spec made: the queued "scores submitted" alerts (dev runs no job runner), the bookings (their score
 * rows cascade), the day (its score sheet cascades), the CV (its stage history cascades) and the requirement. Audit and
 * data-access log rows stay (append-only). Each delete runs on its own, so one failure keeps only that row.
 */
export async function cleanupScoreData(seed: ScoreSeed | null): Promise<void> {
  if (!seed) return;
  const warn = (what: string) => (error: unknown) => console.warn(`${what} kept: ${error instanceof Error ? error.message : String(error)}`);
  await query(
    `delete from background_jobs j where j.type = 'notifications.dispatch' and exists (
       select 1 from interview_score_sheets s where s.slot_id = $1 and j.dedupe_key like 'notify%:interview-scores-submitted:' || s.id::text || ':%')`,
    [seed.slot.id],
  ).catch(warn("Queued score alerts"));
  await query("delete from slot_bookings where slot_id = $1", [seed.slot.id]).catch(warn("Bookings"));
  await query("delete from booking_slots where id = $1", [seed.slot.id]).catch(warn("Interview day"));
  await query("delete from cv_submissions where id = $1", [seed.cv.id]).catch(warn("CV"));
  await query("delete from requirement_requests where id = $1", [seed.requirement.id]).catch(warn("Requirement"));
}
