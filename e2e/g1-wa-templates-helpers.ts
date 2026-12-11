import { indianMobile, query } from "./d2-family-contacts-helpers";

/**
 * Test data for the WhatsApp templates and send-to-many spec (g1-wa-templates.spec.ts). Sources (CVs, a requirement
 * poster, a booking slot with bookings) are seeded directly; the spec makes the batches, the opt-outs and its own
 * template through the UI, and cleanupWaData() removes exactly those rows afterwards. Audit and data-access rows stay
 * (append-only). The database guard (127.0.0.1 / localhost only) is the one in d2-family-contacts-helpers.ts.
 */

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const randomCode = (length: number): string => Array.from({ length }, () => CROCKFORD[Math.floor(Math.random() * CROCKFORD.length)]).join("");

export type WaCv = { id: string; code: string; name: string; firstName: string; phone: string };
export type WaBooking = { id: string; code: string; name: string; firstName: string; phone: string };

export type WaData = {
  tag: string;
  /** Trade on the poster, the CVs and the slot (unique per run, so only these CVs match the poster). */
  trade: string;
  /** Job category on the three CVs (the Applicants "trade" filter). */
  category: { id: string; name: string };
  /** Newest CV: listed first in the matches, gets the job alert. Same number as bookingSameNumber. */
  cvSent: WaCv;
  /** Replies STOP in the queue (opt-out, scope all). */
  cvStop: WaCv;
  /** Its number goes on the opt-out list before any batch (Opt-outs page). */
  cvOptedOut: WaCv;
  /** Draft requirement poster (UAE) for `trade`. */
  poster: { id: string; title: string };
  /** Upcoming trade test slot (office date in 5 days, 09:30). */
  slot: { id: string; code: string; title: string; date: string; startTime: string; venue: string };
  /** A booking with the same number as cvSent (the CV card's history follows the number across sources). */
  bookingSameNumber: WaBooking;
  bookingOther: WaBooking;
};

async function insertCv(values: { code: string; name: string; phone: string; trade: string; categoryId: string; createdDaysAgo: number }): Promise<string> {
  const [row] = await query<{ id: string }>(
    `insert into cv_submissions (code, name, phone, trade_label, job_category_id, experience_years, preferred_country_code, status, status_changed_at, consent_to_contact, source_page, created_at, updated_at)
     values ($1, $2, $3, $4, $5, 4, 'AE', 'received', now(), true, 'e2e-wa-templates', now() - make_interval(days => $6::int), now() - make_interval(days => $6::int))
     returning id`,
    [values.code, values.name, values.phone, values.trade, values.categoryId, values.createdDaysAgo],
  );
  return row!.id;
}

async function insertBooking(values: { code: string; slotId: string; name: string; phone: string; trade: string }): Promise<string> {
  const [row] = await query<{ id: string }>(
    `insert into slot_bookings (code, slot_id, name, phone, trade, seats, status, consent_to_contact, source)
     values ($1, $2, $3, $4, $5, 1, 'booked', true, 'staff') returning id`,
    [values.code, values.slotId, values.name, values.phone, values.trade],
  );
  return row!.id;
}

/** "YYYY-MM-DD" `days` after today in the office time zone. */
function officeDate(days: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

export async function seedWaData(): Promise<WaData> {
  const tag = `${Date.now().toString(36)}${randomCode(3).toLowerCase()}`;
  const upper = tag.toUpperCase();
  const trade = `Wafitter ${tag}`;
  const [category] = await query<{ id: string; name: string }>("select id, name from job_categories where name = 'Carpenter' limit 1");
  if (!category) throw new Error("The job category Carpenter is missing (run the database seed).");

  const cv = async (suffix: string, first: string, createdDaysAgo: number, phone = indianMobile()): Promise<WaCv> => {
    const name = `${first} Wa${tag}`;
    const code = `VSG-CV-E2EW${suffix}${upper}`;
    const id = await insertCv({ code, name, phone, trade, categoryId: category.id, createdDaysAgo });
    return { id, code, name, firstName: first, phone };
  };
  const cvSent = await cv("A", "Arjun", 0);
  const cvStop = await cv("B", "Bhanu", 1);
  const cvOptedOut = await cv("C", "Chandu", 2);

  const posterTitle = `E2E WhatsApp poster ${tag}`;
  const [poster] = await query<{ id: string }>(
    `insert into cms_entries (collection, slug, title, status, data, tags) values ('requirement_posts', $1, $2, 'draft', $3::jsonb, '{}') returning id`,
    [`e2e-wa-${tag}`, posterTitle, JSON.stringify({ countryCode: "AE", trades: [{ trade }] })],
  );

  const slot = { code: `SLT-E2EW${upper}`, title: `E2E WhatsApp trade test ${tag}`, date: officeDate(5), startTime: "09:30", venue: `Venkat Sai test centre ${tag}, Visakhapatnam` };
  const [slotRow] = await query<{ id: string }>(
    `insert into booking_slots (code, kind, title, trade, date, start_time, end_time, venue, capacity, booked_seats, status)
     values ($1, 'trade_test', $2, $3, $4, $5, '12:00', $6, 10, 2, 'open') returning id`,
    [slot.code, slot.title, trade, slot.date, slot.startTime, slot.venue],
  );
  const booking = async (suffix: string, first: string, phone: string): Promise<WaBooking> => {
    const name = `${first} Wa${tag}`;
    const code = `BKG-E2EW${suffix}${upper}`;
    const id = await insertBooking({ code, slotId: slotRow!.id, name, phone, trade });
    return { id, code, name, firstName: first, phone };
  };
  const bookingSameNumber = await booking("A", "Arjun", cvSent.phone);
  const bookingOther = await booking("B", "Devi", indianMobile());

  return {
    tag,
    trade,
    category,
    cvSent,
    cvStop,
    cvOptedOut,
    poster: { id: poster!.id, title: posterTitle },
    slot: { id: slotRow!.id, ...slot },
    bookingSameNumber,
    bookingOther,
  };
}

/** Logged reveals of a person's number through the open route, for one reason ("WhatsApp: Job alert"). */
export async function whatsappOpenLogs(subjectId: string, reason: string): Promise<number> {
  const [row] = await query<{ n: number }>("select count(*)::int as n from data_access_logs where subject_id = $1 and reason = $2", [subjectId, reason]);
  return row?.n ?? 0;
}

/** Recipient rows of one batch, in queue order. */
export async function batchRecipients(batchId: string): Promise<{ status: string; skip_reason: string | null; opened: boolean }[]> {
  return query("select status, skip_reason, opened_at is not null as opened from whatsapp_batch_recipients where batch_id = $1 order by position", [batchId]);
}

/** Opt-out rows the spec created (masked copy of the number), newest first. */
export async function optOutsFor(phones: string[], since: Date): Promise<{ scope: string; reason: string; phone_masked: string }[]> {
  const masks = phones.map((p) => `${p.slice(0, 3)} ******${p.slice(-4)}`);
  return query("select scope, reason, phone_masked from whatsapp_opt_outs where phone_masked = any($1::text[]) and created_at >= $2 order by created_at desc", [masks, since]);
}

/**
 * Remove what the spec created: its batches (recipients cascade), its own template, the opt-outs it added for the
 * seeded numbers, the seeded bookings, slot, CVs and poster.
 */
export async function cleanupWaData(data: WaData | null, extra: { batchIds: string[]; templateTitle: string | null; since: Date }): Promise<void> {
  const warn = (what: string) => (error: unknown) => console.warn(`${what} was kept: ${error instanceof Error ? error.message : String(error)}`);
  if (data) {
    const cvIds = [data.cvSent.id, data.cvStop.id, data.cvOptedOut.id];
    const bookingIds = [data.bookingSameNumber.id, data.bookingOther.id];
    await query(
      `delete from whatsapp_batches where id = any($1::uuid[]) or source_id = any($2::uuid[])
         or id in (select batch_id from whatsapp_batch_recipients where cv_submission_id = any($3::uuid[]) or slot_booking_id = any($4::uuid[]))`,
      [extra.batchIds, [data.poster.id, data.slot.id, ...cvIds], cvIds, bookingIds],
    ).catch(warn("WhatsApp batches"));
  } else if (extra.batchIds.length) {
    await query("delete from whatsapp_batches where id = any($1::uuid[])", [extra.batchIds]).catch(warn("WhatsApp batches"));
  }
  if (extra.templateTitle) await query("delete from whatsapp_templates where title = $1 and built_in_key is null", [extra.templateTitle]).catch(warn("The spec's template"));
  if (!data) return;
  const phones = [data.cvSent.phone, data.cvStop.phone, data.cvOptedOut.phone, data.bookingOther.phone];
  const masks = phones.map((p) => `${p.slice(0, 3)} ******${p.slice(-4)}`);
  await query("delete from whatsapp_opt_outs where phone_masked = any($1::text[]) and created_at >= $2", [masks, extra.since]).catch(warn("Opt-outs"));
  await query("delete from slot_bookings where id = any($1::uuid[])", [[data.bookingSameNumber.id, data.bookingOther.id]]).catch(warn("Seeded bookings"));
  await query("delete from booking_slots where id = $1", [data.slot.id]).catch(warn("Seeded slot"));
  await query("delete from cv_submissions where id = any($1::uuid[])", [[data.cvSent.id, data.cvStop.id, data.cvOptedOut.id]]).catch(warn("Seeded CVs"));
  await query("delete from cms_entries where id = $1", [data.poster.id]).catch(warn("Seeded poster"));
}
