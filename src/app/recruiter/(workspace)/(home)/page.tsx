import type { Metadata } from "next";

import { ConductReminderCard } from "@/components/recruiter/new-look/conduct-reminder-card";
import { logger } from "@/lib/logger";
import { requireOrgMember } from "@/modules/identity/authz";
import { conductReminder } from "@/modules/partner-portal/conduct-reminder";
import { featureOn } from "@/modules/settings/feature-gate";

import { viewerTimeZone } from "../_lib/page-utils";
import { ClassicPartnerHome } from "./_components/classic-home";
import { NewPartnerHome } from "./_components/new-home";

export const metadata: Metadata = { title: "Dashboard" };

/**
 * Partner Portal home. partner.new_look on: the new look; off: the previous home, unchanged. The code of conduct
 * reminder (partner.conduct_reminders) shows in both looks; a failing reminder read hides only the card.
 */
export default async function RecruiterDashboardPage() {
  const ctx = await requireOrgMember("recruitment_partner");
  const timeZone = viewerTimeZone(ctx);
  const [newLook, reminder] = await Promise.all([
    featureOn("partner.new_look"),
    conductReminder(ctx).catch((error: unknown) => {
      logger.warn("Partner conduct reminder failed", { error });
      return null;
    }),
  ]);
  const reminderCard = reminder ? <ConductReminderCard reminder={reminder} timeZone={timeZone} /> : null;
  if (!newLook) return <ClassicPartnerHome reminder={reminderCard} />;
  return <NewPartnerHome ctx={ctx} timeZone={timeZone} reminder={reminder} reminderCard={reminderCard} />;
}
