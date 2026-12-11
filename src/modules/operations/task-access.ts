import "server-only";

import { eq, inArray, or, type SQL } from "drizzle-orm";

import { tasks } from "@/db/schema";
import { env } from "@/lib/env";
import type { StaffContext } from "@/modules/identity/authz";
import { isValidTimeZone } from "@/modules/recruitment/timezone";

import { canSeeAllTasks, relatedTypesFor } from "./task-rules";

/**
 * Who sees which staff task (used by every task list, the detail panel, record cards and every task write):
 * super admins and tasks.team see all; everyone else sees the tasks they created, the tasks assigned to them and the
 * tasks linked to a kind of record they can open. A hidden task is reported as "not found", never "forbidden".
 */

/** SQL condition for the tasks the viewer may see; undefined when they see every task. */
export function visibleTaskCondition(ctx: StaffContext): SQL | undefined {
  if (canSeeAllTasks(ctx)) return undefined;
  const types = relatedTypesFor(ctx.permissions);
  const own = [eq(tasks.createdByUserId, ctx.user.id), eq(tasks.assignedToUserId, ctx.user.id)];
  return or(...own, ...(types.length ? [inArray(tasks.relatedType, types)] : []));
}

/** The viewer's zone for "today", snoozes and follow-ups: their account time zone, else the office zone. */
export function staffZone(ctx: Pick<StaffContext, "user">): string {
  return userZone(ctx.user.timezone);
}

/** A staff account's zone from its stored time zone (invalid or empty: the office zone). */
export function userZone(timezone: string | null | undefined): string {
  return isValidTimeZone(timezone) ? timezone : officeZone();
}

/** The office zone (env DEFAULT_TIMEZONE, India time by default): repeats follow it so the whole team shares one rhythm. */
export function officeZone(): string {
  return env().DEFAULT_TIMEZONE;
}
