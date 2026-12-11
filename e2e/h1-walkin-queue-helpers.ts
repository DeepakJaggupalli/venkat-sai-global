import { indianMobile, query } from "./d2-family-contacts-helpers";

/**
 * Test data for the token queue spec (h1-walkin-queue.spec.ts): one interview slot TODAY (office time zone) with two
 * bookings, made straight in the LOCAL database. The queue, its tokens and the bookings the desk makes (walk-in, door
 * walk-in) are made through the screens and removed here afterwards by the slot and the seeded venue.
 * The database guard (127.0.0.1 / localhost only) is the one in d2-family-contacts-helpers.ts.
 */

const OFFICE_TIME_ZONE = "Asia/Kolkata";

const randomDigits = (length: number): string => Array.from({ length }, () => Math.floor(Math.random() * 10)).join("");

/** Today in the office time zone (YYYY-MM-DD): queues and tokens follow the venue's date. */
export const officeToday = (): string => new Intl.DateTimeFormat("en-CA", { timeZone: OFFICE_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export type QueueBooking = { id: string; code: string; name: string; phone: string };

export type QueueSeed = {
  /** "Q<random>": in the slot title, the venue and every name, so the rows of one run are told apart. */
  tag: string;
  today: string;
  slot: { id: string; code: string; title: string; venue: string; trade: string };
  booking1: QueueBooking;
  booking2: QueueBooking;
};

async function insertBooking(slotId: string, name: string, trade: string): Promise<QueueBooking> {
  const code = `VSG-BKG-8${randomDigits(5)}`;
  const phone = indianMobile();
  const [row] = await query<{ id: string }>(
    `insert into slot_bookings (code, slot_id, name, phone, trade, seats, status, consent_to_contact, source)
     values ($1, $2, $3, $4, $5, 1, 'booked', true, 'staff') returning id`,
    [code, slotId, name, phone, trade],
  );
  return { id: row!.id, code, name, phone };
}

/** Remove the queues of earlier runs of this spec (their venue starts with "E2E Queue hall"), so today has no open queue of ours. */
export async function removeLeftoverQueues(): Promise<void> {
  await query("delete from walkin_queue_days where venue like 'E2E Queue hall %'");
}

export async function seedQueueData(): Promise<QueueSeed> {
  const tag = `Q${Date.now().toString(36).toUpperCase()}${randomDigits(3)}`;
  const today = officeToday();
  const trade = "Pipe welder";
  const title = `E2E interview ${tag}`;
  const venue = `E2E Queue hall ${tag}, Visakhapatnam`;
  const code = `VSG-SLT-8${randomDigits(6)}`;
  const [slot] = await query<{ id: string }>(
    `insert into booking_slots (code, kind, title, trade, date, start_time, end_time, venue, capacity, booked_seats, status)
     values ($1, 'interview', $2, $3, $4, '09:00', '17:00', $5, 20, 2, 'open') returning id`,
    [code, title, trade, today, venue],
  );
  const booking1 = await insertBooking(slot!.id, `Ravi Booked ${tag}`, trade);
  const booking2 = await insertBooking(slot!.id, `Suresh Booked ${tag}`, trade);
  return { tag, today, slot: { id: slot!.id, code, title, venue, trade }, booking1, booking2 };
}

/** The booking's status (booked, attended, ...). */
export async function bookingStatus(id: string): Promise<string | null> {
  const [row] = await query<{ status: string }>("select status from slot_bookings where id = $1", [id]);
  return row?.status ?? null;
}

/**
 * Remove what the spec made: the queue days at the seeded venue (tokens cascade), every booking of the seeded slot
 * (the seeded two and those the desk made) and the slot. Audit rows stay (append-only). Each delete runs on its own.
 */
export async function cleanupQueueData(seed: QueueSeed | null): Promise<void> {
  if (!seed) return;
  const warn = (what: string) => (error: unknown) => console.warn(`${what} kept: ${error instanceof Error ? error.message : String(error)}`);
  await query("delete from walkin_queue_days where venue = $1", [seed.slot.venue]).catch(warn("Queue days"));
  await query("delete from slot_bookings where slot_id = $1", [seed.slot.id]).catch(warn("Bookings"));
  await query("delete from booking_slots where id = $1", [seed.slot.id]).catch(warn("Slot"));
}
