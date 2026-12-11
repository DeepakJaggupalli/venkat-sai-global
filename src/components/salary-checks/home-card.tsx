import { Wallet } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { SectionCard } from "@/components/dashboard";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { getLocale } from "@/i18n/server";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/modules/identity/session";
import { answerMySalaryCheckAction } from "@/modules/salary-checks/actions";
import { salaryFormLabels, salaryTranslator } from "@/modules/salary-checks/i18n";
import { salaryCheckStateForUser, type SalaryCheckState } from "@/modules/salary-checks/queries";
import { monthLabel, officeSalaryMessage, toMonthParam } from "@/modules/salary-checks/rules";
import { featureOn } from "@/modules/settings/feature-gate";

import { SalaryAnswerForm } from "./salary-answer-form";

/**
 * People Portal home: "Did you receive your full salary for <month> on time?" for a worker abroad whose verified
 * phone matches their latest Departed CV, while a month waits for an answer; a follow-up card while a reported problem
 * is open. Only the reference and trade are shown (never the employer), in case a phone is shared. Nothing otherwise,
 * while switched off, or on failure. The page renders it for adults only. Kept out of analytics.
 */
export async function SalaryCheckHomeCard({ user }: { user: SessionUser }) {
  let state: SalaryCheckState;
  try {
    state = await salaryCheckStateForUser(user);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Salary check home card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  const { due, open } = state;
  if (!due && !open) return null;
  const [locale, helpOn] = await Promise.all([getLocale(), featureOn("ops.help_requests")]);
  const t = salaryTranslator(locale);

  return (
    <div id="salary-check" className="scroll-mt-24" data-testid={due ? "talent-salary-card" : "talent-salary-open"} data-analytics-ignore>
      {due ? (
        <SectionCard icon={Wallet} title={t("portal.title", { month: monthLabel(due.month, locale) })} description={t("portal.reference", { code: due.cvCode, trade: due.trade })}>
          <SalaryAnswerForm
            key={`${due.cvSubmissionId}:${due.month}`}
            action={answerMySalaryCheckAction}
            hidden={{ cvSubmissionId: due.cvSubmissionId, month: toMonthParam(due.month) }}
            labels={salaryFormLabels(t, monthLabel(due.month, locale), { portal: true })}
            whatsappMessage={officeSalaryMessage(monthLabel(due.month, "en"))}
            needHelpHref={helpOn ? "/talent/need-help" : null}
            idPrefix="talent-salary"
            card
          />
        </SectionCard>
      ) : open ? (
        <SectionCard icon={Wallet} title={t("open.title", { month: monthLabel(open.month, locale) })} description={t("portal.reference", { code: open.cvCode, trade: open.trade })}>
          <div className="space-y-4">
            <p className="text-sm text-foreground">{t("open.text")}</p>
            <WhatsAppButton label={t("whatsapp")} message={officeSalaryMessage(monthLabel(open.month, "en"))} />
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}
