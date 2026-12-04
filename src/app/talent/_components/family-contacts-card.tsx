import { Users } from "lucide-react";

import { PillLink, SectionCard } from "@/components/dashboard";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import { getT } from "@/i18n/server";
import { listOwnFamilyContacts } from "@/modules/family-contacts/queries";
import { isFamilyStatus } from "@/modules/family-contacts/rules";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * People Portal home: "Your family" prompt for workers whose linked CV (verified phone) is at Visa, Ticket or
 * Departed, while family contacts and check-ins are switched on. It also stays for workers who have contacts stored
 * (another stage, or a switch off), so they can always reach /talent/family to remove them. Nothing for anyone else.
 */
export async function FamilyContactsHomeCard({ submissions }: { submissions: readonly { id: string; status: CvSubmissionStatus }[] }) {
  if (!submissions.length) return null;
  const off = await featureOff("ops.worker_checkins", "ops.family_contacts");
  const travelling = !off && submissions.some((s) => isFamilyStatus(s.status));
  if (!travelling && !(await listOwnFamilyContacts(submissions.map((s) => s.id))).length) return null;
  const t = await getT("worker-family");
  return (
    <SectionCard title={t("home.title")} icon={Users}>
      <div className="space-y-3" data-testid="family-home-card">
        <p className="text-sm text-muted-foreground">{t(off ? "list.offNote" : "home.text")}</p>
        <PillLink action={{ label: t("home.open"), href: "/talent/family", variant: "secondary" }} />
      </div>
    </SectionCard>
  );
}
