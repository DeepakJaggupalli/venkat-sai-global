"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { CALENDAR_LINK_PATH } from "./rules";
import { feedTypesSchema, stopStaffLinkSchema } from "./schemas";
import { renewOwnFeed, saveOwnFeed, stopOwnFeed, stopStaffFeed } from "./service";

/**
 * Calendar link actions (/admin/calendar/link). Each checks both calendar switches, then the staff member, then calls
 * the service. Own-link actions never take a user id; stopping someone else's link needs users.security (checked here
 * and again in the service).
 */

async function guard() {
  await assertFeature("ops.office_calendar", "ops.office_calendar_feed");
}

export const saveCalendarLinkAction = createFormAction(feedTypesSchema, async (input) => {
  await guard();
  const ctx = await requireStaff();
  const saved = await saveOwnFeed(ctx, input);
  revalidatePath(CALENDAR_LINK_PATH);
  return ok(saved, "Calendar link saved");
});

export const newCalendarLinkAction = createAction(z.object({}), async () => {
  await guard();
  const ctx = await requireStaff();
  await renewOwnFeed(ctx);
  revalidatePath(CALENDAR_LINK_PATH);
  return ok(undefined, "New link made. The old link has stopped working: add the new one to your calendar app.");
});

export const stopCalendarLinkAction = createAction(z.object({}), async () => {
  await guard();
  const ctx = await requireStaff();
  await stopOwnFeed(ctx);
  revalidatePath(CALENDAR_LINK_PATH);
  return ok(undefined, "Calendar link stopped");
});

export const stopStaffCalendarLinkAction = createAction(stopStaffLinkSchema, async (input) => {
  await guard();
  const ctx = await requireStaff("users.security");
  await stopStaffFeed(ctx, input);
  revalidatePath(CALENDAR_LINK_PATH);
  return ok(undefined, "Link stopped");
});
