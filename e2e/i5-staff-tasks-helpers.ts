import { indianMobile, query } from "./d2-family-contacts-helpers";

/**
 * Test data for the staff tasks spec (i5-staff-tasks.spec.ts), made straight in the LOCAL database (the guard is the
 * one in d2-family-contacts-helpers.ts): an employer organisation with one requirement, a CV with an open help request,
 * a closed trade test day, the admin's own tasks (one due two hours ago, one on the organisation) and the content
 * manager's own task (due tomorrow at 12:00). Every task the screens make is linked to these records or carries the run's
 * tag in its title, so the cleanup removes exactly those (with their notifications and notes) and then the records.
 */

/** The E2E staff accounts have no time zone of their own, so their days and times are the office's. */
export const OFFICE_TIME_ZONE = "Asia/Kolkata";

const randomDigits = (length: number): string => Array.from({ length }, () => Math.floor(Math.random() * 10)).join("");

/** Today in the office time zone (YYYY-MM-DD). */
export const officeToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: OFFICE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export const addDays = (iso: string, days: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The instant of an office wall-clock time ("HH:MM"); India has no daylight saving. */
export const officeInstant = (date: string, time: string): Date => new Date(`${date}T${time}:00+05:30`);

/** How the Command Centre prints a date and time ("12 Dec 2026, 9:00 am"): formatDateTime in the office zone. */
export const officeDateTime = (value: Date): string => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: OFFICE_TIME_ZONE }).format(value);

export type StaffAccount = { id: string; name: string };

export type TasksSeed = {
  /** "T<random>": in every seeded title and name, so the rows of one run are told apart. */
  tag: string;
  admin: StaffAccount;
  ops: StaffAccount;
  content: StaffAccount;
  /** Settings staff_tasks.summary_hour: the time of Tomorrow / Next week follow-ups and morning snoozes. */
  morningHour: number;
  org: { id: string; name: string };
  requirement: { id: string; code: string };
  cv: { id: string; code: string };
  helpRequest: { id: string; code: string };
  slot: { id: string; code: string };
  /** The admin's own task, due two hours ago (on Today, overdue). */
  adminTask: { id: string; title: string; dueAt: Date };
  /** The content manager's own task, due tomorrow at 12:00 (on their Upcoming). */
  contentTask: { id: string; title: string; dueAt: Date };
  /** The admin's own task on the organisation, due in two days at 11:00 (anyone who can open organisations sees it). */
  orgTask: { id: string; title: string; dueAt: Date };
};

async function account(email: string): Promise<StaffAccount> {
  const [row] = await query<{ id: string; name: string }>("select id, display_name as name from users where lower(email) = lower($1) and is_staff", [email]);
  if (!row) throw new Error("A seeded E2E staff account is missing: run npm run db:seed:e2e.");
  return row;
}

/** An open task of `owner` (who also made it), optionally linked to an organisation. */
async function insertTask(title: string, owner: string, dueAt: Date, organizationId: string | null = null): Promise<{ id: string; title: string; dueAt: Date }> {
  const [row] = await query<{ id: string }>(
    `insert into tasks (title, status, priority, due_at, assigned_to_user_id, created_by_user_id, related_type, related_id, organization_id)
     values ($1, 'todo', 'normal', $2, $3, $3, $4, $5, $5) returning id`,
    [title, dueAt, owner, organizationId ? "organization" : null, organizationId],
  );
  return { id: row!.id, title, dueAt };
}

/** Ids of the rows made so far, so a seed that fails half way removes what it made. */
type SeededIds = { tag: string; org?: string; requirement?: string; cv?: string; helpRequest?: string; slot?: string };

export async function seedTasksData(emails: { admin: string; ops: string; content: string }): Promise<TasksSeed> {
  const tag = `T${Date.now().toString(36).toUpperCase()}${randomDigits(3)}`;
  const made: SeededIds = { tag };
  try {
    return await insertSeed(tag, emails, made);
  } catch (error) {
    await removeSeeded(made);
    throw error;
  }
}

async function insertSeed(tag: string, emails: { admin: string; ops: string; content: string }, made: SeededIds): Promise<TasksSeed> {
  const [admin, ops, content] = [await account(emails.admin), await account(emails.ops), await account(emails.content)];
  const [hour] = await query<{ value: unknown }>("select value from platform_settings where key = 'staff_tasks.summary_hour'");
  const morningHour = typeof hour?.value === "number" ? hour.value : 9;

  const orgName = `E2E Tasks Employer ${tag} (test)`;
  const [org] = await query<{ id: string }>("insert into organizations (type, name, slug, status, country_code) values ('employer', $1, $2, 'verified', 'AE') returning id", [
    orgName,
    `e2e-tasks-${tag.toLowerCase()}`,
  ]);
  made.org = org!.id;

  // The array columns have no database default (Drizzle fills them in on insert).
  const requirementCode = `VSG-REQ-E2E${tag}`;
  const [requirement] = await query<{ id: string }>(
    `insert into requirement_requests (code, organization_id, source, kind, title, organization_name, contact_name, country_code, total_positions, benefits, attachment_file_ids, status, submitted_at)
     values ($1, $2, 'staff_entry', 'bulk', $3, $4, 'E2E Contact (test)', 'AE', 5, '{}', '{}', 'submitted', now()) returning id`,
    [requirementCode, org!.id, `E2E Pipe welders ${tag} (test)`, orgName],
  );
  made.requirement = requirement!.id;

  const cvCode = `VSG-CV-E2E${tag}`;
  const phone = indianMobile();
  const [cv] = await query<{ id: string }>(
    `insert into cv_submissions (code, name, phone, trade_label, preferred_country_code, status, status_changed_at, consent_to_contact, source_page)
     values ($1, $2, $3, 'Pipe welder', 'AE', 'received', now(), true, 'e2e-staff-tasks') returning id`,
    [cvCode, `E2E Tasks Worker ${tag}`, phone],
  );
  made.cv = cv!.id;

  const helpCode = `VSG-HLP-E2E${tag}`;
  const [help] = await query<{ id: string }>(
    "insert into help_requests (code, source, kind, status, cv_submission_id, contact_phone, country_code, locale) values ($1, 'checkin_link', 'other', 'open', $2, $3, 'AE', 'en') returning id",
    [helpCode, cv!.id, phone],
  );
  made.helpRequest = help!.id;

  // Closed, so the public booking pages never offer it while the spec runs.
  const slotCode = `VSG-SLT-E2E${tag}`;
  const [slot] = await query<{ id: string }>(
    `insert into booking_slots (code, kind, title, trade, date, start_time, end_time, venue, capacity, booked_seats, status)
     values ($1, 'trade_test', $2, 'Pipe welder', $3, '10:00', '13:00', 'Venkat Sai test centre, Visakhapatnam', 10, 0, 'closed') returning id`,
    [slotCode, `E2E Tasks test day ${tag} (test)`, addDays(officeToday(), 5)],
  );
  made.slot = slot!.id;

  const adminTask = await insertTask(`E2E Call the embassy ${tag} (test)`, admin.id, new Date(Date.now() - 2 * 3_600_000));
  const contentTask = await insertTask(`E2E Update the events page ${tag} (test)`, content.id, officeInstant(addDays(officeToday(), 1), "12:00"));
  const orgTask = await insertTask(`E2E Ask for the demand letter ${tag} (test)`, admin.id, officeInstant(addDays(officeToday(), 2), "11:00"), org!.id);

  return {
    tag,
    admin,
    ops,
    content,
    morningHour,
    org: { id: org!.id, name: orgName },
    requirement: { id: requirement!.id, code: requirementCode },
    cv: { id: cv!.id, code: cvCode },
    helpRequest: { id: help!.id, code: helpCode },
    slot: { id: slot!.id, code: slotCode },
    adminTask,
    contentTask,
    orgTask,
  };
}

export type TaskRow = {
  id: string;
  title: string;
  status: string;
  due_at: Date | null;
  first_due_at: Date | null;
  snooze_count: number;
  recurrence: string;
  assigned_to_user_id: string | null;
  created_by_user_id: string | null;
  completed_by_user_id: string | null;
  organization_id: string | null;
  related_type: string | null;
  related_id: string | null;
  repeated_from_task_id: string | null;
};

const TASK_COLUMNS =
  "id, title, status, due_at, first_due_at, snooze_count, recurrence, assigned_to_user_id, created_by_user_id, completed_by_user_id, organization_id, related_type, related_id, repeated_from_task_id";

export async function taskById(id: string): Promise<TaskRow | null> {
  const [row] = await query<TaskRow>(`select ${TASK_COLUMNS} from tasks where id = $1`, [id]);
  return row ?? null;
}

/** Tasks linked to one record, oldest first. */
export async function tasksOn(relatedType: string, relatedId: string): Promise<TaskRow[]> {
  return query<TaskRow>(`select ${TASK_COLUMNS} from tasks where related_type = $1 and related_id = $2 order by created_at, id`, [relatedType, relatedId]);
}

/** Tasks with this exact title, oldest first (a repeating task and the next ones share it). */
export async function tasksTitled(title: string): Promise<TaskRow[]> {
  return query<TaskRow>(`select ${TASK_COLUMNS} from tasks where title = $1 order by created_at, id`, [title]);
}

/**
 * Remove what the spec made: the tasks on the seeded records or with the run's tag (their notifications, queued
 * notification jobs and task notes first), then the help request (its timeline cascades), the trade test day, the
 * requirement, the organisation and the CV. Audit and data-access rows stay (append-only). Each step runs on its own,
 * so one kept row never keeps the others.
 */
export async function cleanupTasksData(seed: TasksSeed | null): Promise<void> {
  if (!seed) return;
  await removeSeeded({ tag: seed.tag, org: seed.org.id, requirement: seed.requirement.id, cv: seed.cv.id, helpRequest: seed.helpRequest.id, slot: seed.slot.id });
}

async function removeSeeded(made: SeededIds): Promise<void> {
  const warn = (what: string) => (error: unknown) => console.warn(`${what} kept: ${error instanceof Error ? error.message : String(error)}`);
  const records = [made.org, made.requirement, made.cv, made.helpRequest, made.slot].filter((id): id is string => Boolean(id));
  const ids = (
    await query<{ id: string }>("select id from tasks where title like $1 or related_id = any($2::uuid[]) or organization_id = any($2::uuid[])", [`%${made.tag}%`, records]).catch(
      (error: unknown) => {
        warn("Tasks")(error);
        return [];
      },
    )
  ).map((r) => r.id);
  if (ids.length) {
    const links = ids.map((id) => `/admin/tasks?task=${id}`);
    await query("delete from notifications where link = any($1::text[])", [links]).catch(warn("Task notifications"));
    await query("delete from background_jobs where status = 'queued' and payload->>'link' = any($1::text[])", [links]).catch(warn("Queued task notifications"));
    await query("delete from internal_notes where entity_type = 'task' and entity_id = any($1::uuid[])", [ids]).catch(warn("Task notes"));
    await query("delete from tasks where id = any($1::uuid[])", [ids]).catch(warn("Tasks"));
  }
  const steps: [string, string, string | undefined][] = [
    ["Help request", "delete from help_requests where id = $1", made.helpRequest],
    ["Trade test day", "delete from booking_slots where id = $1", made.slot],
    ["Requirement", "delete from requirement_requests where id = $1", made.requirement],
    ["Organisation", "delete from organizations where id = $1", made.org],
    ["CV", "delete from cv_submissions where id = $1", made.cv],
  ];
  for (const [what, sql, id] of steps) if (id) await query(sql, [id]).catch(warn(what));
}
