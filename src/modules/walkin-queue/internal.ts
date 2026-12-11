import "server-only";

import { eq } from "drizzle-orm";

import type { DbOrTx } from "@/db";
import { walkinQueueDays } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { QUEUE_PERMISSION } from "./schemas";

/** Shared helpers of the token queue queries and services (authorisation, row lock, database errors). */

export type QueueDayRow = typeof walkinQueueDays.$inferSelect;

/** Desk work: the bookings permission and the switch, re-checked in every query and service. */
export async function assertQueueStaff(ctx: StaffContext): Promise<void> {
  if (!staffCan(ctx, QUEUE_PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  await assertFeature("ops.walkin_queue");
}

/**
 * Lock a queue day (FOR NO KEY UPDATE: it serialises the queue's own changes but never blocks the foreign-key checks
 * of token inserts). Every change takes the day first, then its tokens, so desks and the door page never deadlock.
 */
export async function lockDay(dayId: string, tx: DbOrTx): Promise<QueueDayRow> {
  const [day] = await tx.select().from(walkinQueueDays).where(eq(walkinQueueDays.id, dayId)).for("no key update").limit(1);
  if (!day) throw new ActionError("This queue could not be found.", { code: "not_found" });
  return day;
}

/** PostgreSQL unique violation on the named index (drizzle wraps driver errors in `cause`). */
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  for (const c of [error, (error as { cause?: unknown })?.cause]) {
    if (c && typeof c === "object" && "code" in c) {
      const e = c as { code?: unknown; constraint?: unknown };
      return e.code === "23505" && e.constraint === constraint;
    }
  }
  return false;
}
