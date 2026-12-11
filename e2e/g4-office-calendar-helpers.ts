import { query } from "./d2-family-contacts-helpers";

/**
 * Test data for the office calendar spec (g4-office-calendar.spec.ts). The calendar owns no business data: it reads
 * slots, CVs, worker returns, leads, tasks and CMS events. Making each through its own screens would only test other
 * features, so this seeds one row per source directly (dates relative to today in the office time zone) and removes
 * exactly those rows, plus the calendar links of the seeded staff accounts, afterwards.
 * The database guard (127.0.0.1 / localhost only) is the one in d2-family-contacts-helpers.ts.
 */

export const OFFICE_TIME_ZONE = "Asia/Kolkata";

const randomDigits = (length: number): string => Array.from({ length }, () => Math.floor(Math.random() * 10)).join("");

/** Today in the office time zone (YYYY-MM-DD): the E2E staff accounts have no time zone of their own. */
export const officeToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: OFFICE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export const addDays = (iso: string, days: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

export type SeededItem = { id: string; title: string; date: string };

export type CalendarSeed = {
  /** "E2E-CAL-<random>": in every title, so the rows of one run are told apart. */
  tag: string;
  today: string;
  /** Trade test day tomorrow, 10:00 to 13:00 venue time. */
  slot: SeededItem & { code: string };
  /** CV at the Visa stage whose passport expires the day after tomorrow. */
  passportCv: SeededItem & { code: string; name: string; phone: string };
  /** Departed CV, abroad, contract ending in 3 days. */
  abroadCv: SeededItem & { code: string; name: string; phone: string; returnId: string };
  /** Open lead with a follow-up today at 15:00. */
  lead: SeededItem & { code: string; name: string };
  /** The admin's task due today at 16:00. */
  adminTask: SeededItem;
  /** The admin's task due yesterday (overdue). */
  adminOverdueTask: SeededItem;
  /** The content manager's own task, due tomorrow at 12:00. */
  contentTask: SeededItem;
  /** Draft CMS event in 4 days at 11:00. */
  event: SeededItem & { slug: string };
};

const at = (date: string, time: string) => ({ date, time });

async function userId(email: string): Promise<string> {
  const [row] = await query<{ id: string }>("select id from users where lower(email) = lower($1)", [email]);
  if (!row) throw new Error("A seeded E2E staff account is missing: run npm run db:seed:e2e.");
  return row.id;
}

async function insertTask(title: string, assignee: string, due: { date: string; time: string }): Promise<string> {
  const [row] = await query<{ id: string }>(
    `insert into tasks (title, status, assigned_to_user_id, due_at) values ($1, 'todo', $2, ($3::date + $4::time) at time zone '${OFFICE_TIME_ZONE}') returning id`,
    [title, assignee, due.date, due.time],
  );
  return row!.id;
}

export async function seedOfficeCalendarData(emails: { admin: string; content: string }): Promise<CalendarSeed> {
  const tag = `E2E-CAL-${Date.now().toString(36).toUpperCase()}${randomDigits(3)}`;
  const today = officeToday();
  const [adminId, contentId] = [await userId(emails.admin), await userId(emails.content)];

  const slotDate = addDays(today, 1);
  const slotCode = `VSG-SLT-9${randomDigits(6)}`;
  const slotTitle = `${tag} 6G pipe welding test`;
  const [slot] = await query<{ id: string }>(
    `insert into booking_slots (code, kind, title, trade, date, start_time, end_time, venue, capacity, booked_seats, status)
     values ($1, 'trade_test', $2, 'Pipe welder', $3, '10:00', '13:00', 'Venkat Sai test centre, Visakhapatnam', 10, 0, 'open') returning id`,
    [slotCode, slotTitle, slotDate],
  );

  const passportName = `E2E Cal Worker ${tag}`;
  const passportPhone = `+9197${randomDigits(8)}`;
  const passportCode = `VSG-CV-E2EC${tag.slice(8)}P`;
  const passportDate = addDays(today, 2);
  const [passportCv] = await query<{ id: string }>(
    `insert into cv_submissions (code, name, phone, trade_label, preferred_country_code, status, status_changed_at, consent_to_contact, source_page, passport_expiry)
     values ($1, $2, $3, 'Pipe welder', 'AE', 'visa', now() - interval '5 days', true, 'e2e-office-calendar', $4) returning id`,
    [passportCode, passportName, passportPhone, passportDate],
  );

  const abroadName = `E2E Cal Abroad ${tag}`;
  const abroadPhone = `+9196${randomDigits(8)}`;
  const abroadCode = `VSG-CV-E2EC${tag.slice(8)}A`;
  const endsOn = addDays(today, 3);
  const [abroadCv] = await query<{ id: string }>(
    `insert into cv_submissions (code, name, phone, trade_label, preferred_country_code, status, status_changed_at, consent_to_contact, source_page)
     values ($1, $2, $3, 'Pipe fitter', 'AE', 'departed', now() - interval '300 days', true, 'e2e-office-calendar') returning id`,
    [abroadCode, abroadName, abroadPhone],
  );
  const [workerReturn] = await query<{ id: string }>(
    "insert into worker_returns (cv_submission_id, status, source, contract_ends_on, country_codes, trades) values ($1, 'abroad', 'staff', $2, '{AE}', '{}') returning id",
    [abroadCv!.id, endsOn],
  );

  const leadName = `E2E Cal Lead ${tag}`;
  const leadCode = `VSG-LEAD-9${randomDigits(6)}`;
  const follow = at(today, "15:00");
  const [lead] = await query<{ id: string }>(
    `insert into leads (code, type, source, status, name, next_follow_up_at)
     values ($1, 'employer', 'referral', 'new', $2, ($3::date + $4::time) at time zone '${OFFICE_TIME_ZONE}') returning id`,
    [leadCode, leadName, follow.date, follow.time],
  );

  const adminTaskTitle = `${tag} call the embassy`;
  const adminTask = await insertTask(adminTaskTitle, adminId, at(today, "16:00"));
  const overdueTitle = `${tag} send the visa papers`;
  const overdueDate = addDays(today, -1);
  const adminOverdueTask = await insertTask(overdueTitle, adminId, at(overdueDate, "10:00"));
  const contentTaskTitle = `${tag} update the events page`;
  const contentTaskDate = addDays(today, 1);
  const contentTask = await insertTask(contentTaskTitle, contentId, at(contentTaskDate, "12:00"));

  const eventDate = addDays(today, 4);
  const eventTitle = `${tag} hiring drive`;
  const eventSlug = `e2e-cal-${tag.slice(8).toLowerCase()}`;
  const [event] = await query<{ id: string }>(
    `insert into cms_entries (collection, slug, locale, title, status, data, tags) values ('events', $1, 'en', $2, 'draft', $3::jsonb, '{}') returning id`,
    [
      eventSlug,
      eventTitle,
      JSON.stringify({
        startsAt: `${eventDate}T11:00:00+05:30`,
        endsAt: `${eventDate}T15:00:00+05:30`,
        timezone: OFFICE_TIME_ZONE,
        format: "in_person",
        eventType: "hiring_drive",
        venue: { name: "Venkat Sai office", city: "Visakhapatnam" },
      }),
    ],
  );

  return {
    tag,
    today,
    slot: { id: slot!.id, code: slotCode, title: slotTitle, date: slotDate },
    passportCv: { id: passportCv!.id, code: passportCode, name: passportName, phone: passportPhone, title: `${passportName} (${passportCode}): passport expires`, date: passportDate },
    abroadCv: { id: abroadCv!.id, code: abroadCode, name: abroadName, phone: abroadPhone, returnId: workerReturn!.id, title: `${abroadName} (${abroadCode}): contract ends`, date: endsOn },
    lead: { id: lead!.id, code: leadCode, name: leadName, title: `Follow up: ${leadName}`, date: today },
    adminTask: { id: adminTask, title: adminTaskTitle, date: today },
    adminOverdueTask: { id: adminOverdueTask, title: overdueTitle, date: overdueDate },
    contentTask: { id: contentTask, title: contentTaskTitle, date: contentTaskDate },
    event: { id: event!.id, slug: eventSlug, title: eventTitle, date: eventDate },
  };
}

/** Open tasks of an account whose due time has passed (the "Still open from earlier" rule of My tasks). */
export async function overdueTaskCount(email: string): Promise<number> {
  const [row] = await query<{ n: number }>(
    "select count(*)::int as n from tasks t join users u on u.id = t.assigned_to_user_id where lower(u.email) = lower($1) and t.status in ('todo', 'in_progress') and t.due_at < now()",
    [email],
  );
  return row?.n ?? 0;
}

/** Remove the calendar links of these accounts (each run starts with no link). */
export async function removeCalendarLinks(emails: readonly string[]): Promise<void> {
  await query("delete from staff_calendar_feeds where user_id in (select id from users where lower(email) = any($1::text[]))", [emails.map((e) => e.toLowerCase())]);
}

/**
 * Remove what the spec seeded and the calendar links of the staff accounts it used. Audit rows stay (append-only).
 * Each delete runs on its own, so one kept row never keeps the others.
 */
export async function cleanupOfficeCalendarData(seed: CalendarSeed | null, emails: readonly string[]): Promise<void> {
  const steps: [string, string, string[]][] = seed
    ? [
        ["slot", "delete from booking_slots where id = $1", [seed.slot.id]],
        ["worker return", "delete from worker_returns where id = $1", [seed.abroadCv.returnId]],
        ["CVs", "delete from cv_submissions where id = any($1::uuid[])", [`{${seed.passportCv.id},${seed.abroadCv.id}}`]],
        ["lead", "delete from leads where id = $1", [seed.lead.id]],
        ["tasks", "delete from tasks where id = any($1::uuid[])", [`{${seed.adminTask.id},${seed.adminOverdueTask.id},${seed.contentTask.id}}`]],
        ["event", "delete from cms_entries where id = $1", [seed.event.id]],
      ]
    : [];
  for (const [what, sql, params] of steps) {
    await query(sql, params).catch((error: unknown) => console.warn(`Seeded ${what} kept: ${error instanceof Error ? error.message : String(error)}`));
  }
  await removeCalendarLinks(emails);
}
