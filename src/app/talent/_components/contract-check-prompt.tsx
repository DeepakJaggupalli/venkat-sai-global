import { ScrollText } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { SectionCard } from "@/components/dashboard";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { logger } from "@/lib/logger";
import { contractPromptLabels, getCheckinT } from "@/modules/checkins/i18n";
import { contractCheckStateForUser, type ContractCheckState } from "@/modules/contract-checks/service";
import type { SessionUser } from "@/modules/identity/session";

import { ContractCheckForm } from "./contract-check-form";

/**
 * People Portal home: "Is your job and pay the same as your contract?" for a worker abroad whose verified phone
 * matches a departed CV that has had a check-in; a status card while a reported problem is open. Only the reference
 * and trade are shown (not the employer), in case a phone is shared. Renders nothing otherwise or on failure.
 */
export async function ContractCheckPrompt({ user }: { user: SessionUser }) {
  let state: ContractCheckState;
  try {
    state = await contractCheckStateForUser(user);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Contract check prompt failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  const { due, open } = state;
  if (!due && !open) return null;
  const { t } = await getCheckinT();
  return due ? (
    <div data-testid="talent-contract-prompt">
      <SectionCard icon={ScrollText} title={t("portal.title")} description={t("portal.reference", { code: due.code, trade: due.trade })}>
        <ContractCheckForm key={due.cvSubmissionId} cvSubmissionId={due.cvSubmissionId} labels={contractPromptLabels(t)} />
      </SectionCard>
    </div>
  ) : open ? (
    <div data-testid="talent-contract-open">
      <SectionCard icon={ScrollText} title={t("portal.openTitle")} description={t("portal.reference", { code: open.code, trade: open.trade })}>
        <div className="space-y-4">
          <p className="text-sm text-foreground">{t("portal.openText")}</p>
          <WhatsAppButton label={t("whatsapp")} message={`Hello Venkat Sai, I am writing about my contract (reference ${open.code}).`} />
        </div>
      </SectionCard>
    </div>
  ) : null;
}
