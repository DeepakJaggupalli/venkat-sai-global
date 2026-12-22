import "server-only";

import type { OrgContext } from "@/modules/identity/authz";
import { PARTNER_CONDUCT } from "@/modules/partner-trust/conduct";
import { getConductStatus } from "@/modules/partner-trust/queries";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * Code of conduct reminder (partner.conduct_reminders, which needs ops.partner_trust): the key rules, when the
 * signed-in member accepted the current version, and whether to read it again. A reminder only: the submission gate
 * (assertPartnerConductAccepted) is unchanged. Only members who submit candidates accept the code, so only they get it.
 */

const DAY_MS = 86_400_000;

export type ConductReminder = {
  version: string;
  /** When this member accepted the current version (null: not accepted yet). */
  acceptedAt: Date | null;
  /** Not accepted, or accepted more than `reminderDays` days ago. */
  due: boolean;
  reminderDays: number;
  /** The first three points of the code; the first is the no-money rule. */
  points: readonly string[];
};

export async function conductReminder(ctx: OrgContext<"recruitment_partner">, now: Date = new Date()): Promise<ConductReminder | null> {
  if (!ctx.permissions.has("partner.candidates.submit") || !(await featureOn("partner.conduct_reminders"))) return null;
  const [status, days] = await Promise.all([getConductStatus(ctx), getSetting("partner_portal.conduct_reminder_days")]);
  const reminderDays = Math.min(730, Math.max(30, Math.round(Number(days)) || 180));
  const acceptedAt = status.accepted ? new Date(status.accepted.acceptedAt) : null;
  const due = !acceptedAt || now.getTime() - acceptedAt.getTime() > reminderDays * DAY_MS;
  return { version: status.version, acceptedAt, due, reminderDays, points: PARTNER_CONDUCT.points.slice(0, 3) };
}
