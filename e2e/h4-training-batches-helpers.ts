import { indianMobile, query } from "./d2-family-contacts-helpers";

/**
 * Test data for the training batches spec (h4-training-batches.spec.ts), made straight in the LOCAL database (the guard
 * is the one in d2-family-contacts-helpers.ts): a published Venkat Sai welding course (Venkat Sai assessment), a batch
 * running since 7 days ago (every day a class day, no trade yet), an assessment centre, three trainees (the seeded
 * People Portal candidate and two profiles without a password) and one more person with a training booking for the
 * course. Everything the screens make for them (attendance, trade tests, certificates, enrolments) is removed by the
 * batch afterwards.
 */

const TIME_ZONE = "Asia/Kolkata";

const randomDigits = (length: number): string => Array.from({ length }, () => Math.floor(Math.random() * 10)).join("");

/** A date in the batch's time zone (YYYY-MM-DD), `offset` days from today. */
export function batchDate(offset = 0): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

export type Trainee = { candidateId: string; userId: string | null; name: string; enrolmentId: string | null };

export type BatchSeed = {
  /** "T<random>": in the course, batch, centre and every seeded name, so the rows of one run are told apart. */
  tag: string;
  course: { id: string; title: string };
  batch: { id: string; code: string; title: string };
  centre: { id: string; name: string };
  slotId: string;
  /** The seeded People Portal candidate (signs in), then two trainees without a password. */
  trainees: [Trainee, Trainee, Trainee];
  /** Booked a training slot of the course; enrolled through the Add learners page. */
  booked: Trainee;
  /** Users this seed created (the seeded candidate's account is not one of them). */
  createdUserIds: string[];
};

async function insertPerson(name: string, tag: string): Promise<Trainee> {
  const [user] = await query<{ id: string }>("insert into users (display_name, email, locale) values ($1, $2, 'en') returning id", [name, `h4-${tag.toLowerCase()}-${randomDigits(6)}@example.test`]);
  const [profile] = await query<{ id: string }>(
    `insert into candidate_profiles (user_id, legal_name, preferred_category_ids, preferred_roles, desired_employment_types, preferred_work_modes, skill_names_cache)
     values ($1, $2, '{}', '{}', '{}', '{}', '{}') returning id`,
    [user!.id, name],
  );
  return { candidateId: profile!.id, userId: user!.id, name, enrolmentId: null };
}

async function enrol(batchId: string, trainee: Trainee): Promise<Trainee> {
  // Joined eight days ago, so every register day of the batch lists them.
  const [row] = await query<{ id: string }>(
    `insert into enrolments (batch_id, candidate_id, status, source, applied_at, confirmed_at, fee_status, result_status)
     values ($1, $2, 'in_progress', 'venkat_sai', now() - interval '8 days', now() - interval '8 days', 'not_applicable', 'pending') returning id`,
    [batchId, trainee.candidateId],
  );
  return { ...trainee, enrolmentId: row!.id };
}

/** The candidate profile and name of a People Portal account. */
async function profileOf(email: string): Promise<Trainee> {
  const [row] = await query<{ id: string; name: string }>(
    "select p.id, coalesce(nullif(trim(p.legal_name), ''), u.display_name) as name from candidate_profiles p join users u on u.id = p.user_id where lower(u.email) = lower($1) and p.deleted_at is null",
    [email],
  );
  if (!row) throw new Error("The seeded candidate account has no candidate profile.");
  return { candidateId: row.id, userId: null, name: row.name, enrolmentId: null };
}

export async function seedBatchData(candidateEmail: string): Promise<BatchSeed> {
  const tag = `T${Date.now().toString(36).toUpperCase()}${randomDigits(3)}`;
  const courseTitle = `E2E Pipe welding course ${tag}`;
  const [course] = await query<{ id: string }>(
    `insert into courses (code, slug, title, summary, category, skill_ids, outcomes, language_codes, fee_type, certification_type, status, published_at)
     values ($1, $2, $3, 'E2E course for the training batches spec.', 'welding', '{}', '{}', '{}', 'free', 'venkat_sai_assessment', 'published', now()) returning id`,
    [`VSG-CRS-8${randomDigits(5)}`, `e2e-pipe-welding-${tag.toLowerCase()}`, courseTitle],
  );
  const batchTitle = `E2E Welding batch ${tag}`;
  const batchCode = `VSG-BAT-8${randomDigits(5)}`;
  const [batch] = await query<{ id: string }>(
    `insert into batches (code, course_id, title, starts_on, ends_on, timezone, mode, venue, city, country_code, class_days, capacity, enrolled_count, status)
     values ($1, $2, $3, $4, $5, $6, 'in_person', 'E2E Workshop bay 2', 'Visakhapatnam', 'IN', '{1,2,3,4,5,6,7}', 20, 3, 'in_progress') returning id`,
    [batchCode, course!.id, batchTitle, batchDate(-7), batchDate(30), TIME_ZONE],
  );
  const centreName = `E2E Test centre ${tag}`;
  const [centre] = await query<{ id: string }>(
    "insert into assessment_centres (name, country_code, city, capabilities, timezone, is_active) values ($1, 'IN', 'Visakhapatnam', '{}', $2, true) returning id",
    [centreName, TIME_ZONE],
  );

  const own = await profileOf(candidateEmail);
  const second = await insertPerson(`Bhanu Trainee ${tag}`, tag);
  const third = await insertPerson(`Chandra Trainee ${tag}`, tag);
  const trainees: [Trainee, Trainee, Trainee] = [await enrol(batch!.id, own), await enrol(batch!.id, second), await enrol(batch!.id, third)];

  const booked = await insertPerson(`Kiran Booker ${tag}`, tag);
  const [slot] = await query<{ id: string }>(
    `insert into booking_slots (code, kind, title, trade, date, start_time, end_time, venue, capacity, booked_seats, status, course_id)
     values ($1, 'training', $2, 'Welder', $3, '09:00', '13:00', 'E2E Workshop bay 2, Visakhapatnam', 10, 1, 'open', $4) returning id`,
    [`VSG-SLT-8${randomDigits(6)}`, `E2E training day ${tag}`, batchDate(-3), course!.id],
  );
  await query(
    `insert into slot_bookings (code, slot_id, user_id, name, phone, trade, seats, status, consent_to_contact, source)
     values ($1, $2, $3, $4, $5, 'Welder', 1, 'booked', true, 'staff')`,
    [`VSG-BKG-8${randomDigits(5)}`, slot!.id, booked.userId, booked.name, indianMobile()],
  );

  return {
    tag,
    course: { id: course!.id, title: courseTitle },
    batch: { id: batch!.id, code: batchCode, title: batchTitle },
    centre: { id: centre!.id, name: centreName },
    slotId: slot!.id,
    trainees,
    booked,
    createdUserIds: [second.userId!, third.userId!, booked.userId!],
  };
}

/** The enrolment of a candidate in the batch (made by the Add learners page). */
export async function enrolmentOf(batchId: string, candidateId: string): Promise<{ id: string; status: string; resultStatus: string } | null> {
  const [row] = await query<{ id: string; status: string; result_status: string }>("select id, status, result_status from enrolments where batch_id = $1 and candidate_id = $2", [batchId, candidateId]);
  return row ? { id: row.id, status: row.status, resultStatus: row.result_status } : null;
}

/** Attendance marks of one date: enrolmentId → status. */
export async function marksOn(batchId: string, date: string): Promise<Record<string, string>> {
  const rows = await query<{ enrolment_id: string; status: string }>(
    "select r.enrolment_id, r.status from attendance_records r join attendance_sessions s on s.id = r.session_id where s.batch_id = $1 and s.session_date = $2",
    [batchId, date],
  );
  return Object.fromEntries(rows.map((r) => [r.enrolment_id, r.status]));
}

/** Number of attendance sessions saved for a date (one register per day, however often it is saved). */
export async function sessionsOn(batchId: string, date: string): Promise<number> {
  const [row] = await query<{ n: string }>("select count(*)::text as n from attendance_sessions where batch_id = $1 and session_date = $2", [batchId, date]);
  return Number(row?.n ?? 0);
}

/**
 * Remove what the spec made, batch first: certificates and issued documents of its enrolments and trade tests, the trade
 * tests, the enrolments (attendance cascades with the batch), the batch, booking, slot, centre and course, then the
 * people this seed created (their notifications cascade). Audit rows stay (append-only). Each step runs on its own.
 */
export async function cleanupBatchData(seed: BatchSeed | null): Promise<void> {
  if (!seed) return;
  const warn = (what: string) => (error: unknown) => console.warn(`${what} kept: ${error instanceof Error ? error.message : String(error)}`);
  const enrolmentIds = "(select id from enrolments where batch_id = $1)";
  const testIds = `(select id from skill_assessments where enrolment_id in ${enrolmentIds})`;
  await query(`delete from issued_documents where enrolment_id in ${enrolmentIds} or skill_assessment_id in ${testIds}`, [seed.batch.id]).catch(warn("Issued documents"));
  await query(`delete from certificates where batch_id = $1 or enrolment_id in ${enrolmentIds} or skill_assessment_id in ${testIds}`, [seed.batch.id]).catch(warn("Certificates"));
  await query(`delete from skill_assessments where enrolment_id in ${enrolmentIds}`, [seed.batch.id]).catch(warn("Trade tests"));
  await query("delete from enrolments where batch_id = $1", [seed.batch.id]).catch(warn("Enrolments"));
  await query("delete from batches where id = $1", [seed.batch.id]).catch(warn("Batch"));
  await query("delete from slot_bookings where slot_id = $1", [seed.slotId]).catch(warn("Booking"));
  await query("delete from booking_slots where id = $1", [seed.slotId]).catch(warn("Slot"));
  await query("delete from assessment_centres where id = $1", [seed.centre.id]).catch(warn("Centre"));
  await query("delete from courses where id = $1", [seed.course.id]).catch(warn("Course"));
  for (const userId of seed.createdUserIds) {
    await query("delete from candidate_profiles where user_id = $1", [userId]).catch(warn("Profile"));
    await query("delete from users where id = $1", [userId]).catch(warn("User"));
  }
}
