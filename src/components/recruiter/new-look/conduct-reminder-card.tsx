import { ShieldCheck } from "lucide-react";

import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import type { ConductReminder } from "@/modules/partner-portal/conduct-reminder";
import { recruiterConductHref } from "@/modules/partner-trust/links";

/**
 * Key rules of the code of conduct where partners work (home and submit pages, switch partner.conduct_reminders).
 * Shows when the member accepted the current version and, when due, a link to read the code again. Never blocks work.
 */
export function ConductReminderCard({ reminder, timeZone, next, className }: { reminder: ConductReminder; timeZone?: string; next?: string; className?: string }) {
  const href = recruiterConductHref(next);
  const action = reminder.due ? { label: reminder.acceptedAt ? "Read the code again" : "Read and accept the code", href } : { label: "Full code", href, variant: "ghost" as const };
  return (
    <SectionCard
      title="Code of conduct: key rules"
      description={
        reminder.acceptedAt ? (
          <>
            You accepted version {reminder.version} on <DateText value={reminder.acceptedAt} timeZone={timeZone} />.
            {reminder.due ? ` It is more than ${reminder.reminderDays} days ago: take a minute to read it again.` : null}
          </>
        ) : (
          `You have not accepted version ${reminder.version} yet. Accept it before your next submission.`
        )
      }
      icon={<ShieldCheck />}
      action={action}
      className={className}
    >
      <ol className="list-decimal space-y-2 pl-5 text-sm leading-6 text-foreground">
        {reminder.points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ol>
    </SectionCard>
  );
}
