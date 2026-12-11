import type { Metadata } from "next";
import type { ReactNode } from "react";

import { WorkerReferralPanel } from "@/components/referrals/worker-referral-panel";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { getReferT } from "@/modules/referrals/i18n";
import { getMyReferralLinkAction } from "@/modules/referrals/worker-actions";
import { getOwnWorkerReferrals, workerReferSafetyLinks } from "@/modules/referrals/worker-queries";
import { requireFeature } from "@/modules/settings/feature-gate";

import { requireOnboardedCandidate } from "../_lib/guard";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getReferT();
  return { title: t("page.title") };
}

/**
 * People Portal "Refer a friend": the worker's personal link (made with one tap from the account's VERIFIED phone;
 * nothing is created on a page load), the friends who applied through it (first name and stage only) and the rules.
 * Adults only. No reward wording on this page.
 */
export default async function TalentReferPage() {
  await requireFeature("site.referrals", "talent.refer_friend");
  const { user, gate } = await requireOnboardedCandidate();
  const { t, locale } = await getReferT();
  const header = <PageHeader title={t("page.title")} description={t("page.intro")} />;
  const notice = (body: ReactNode) => (
    <div className="space-y-6">
      {header}
      <div className="max-w-3xl">{body}</div>
    </div>
  );

  if (gate.minor) {
    return notice(
      <Callout tone="info">
        <span data-testid="worker-referral-minor">{t("page.minor")}</span>
      </Callout>,
    );
  }
  const [view, links] = await Promise.all([getOwnWorkerReferrals(user), workerReferSafetyLinks(locale)]);
  if (!view) {
    return notice(
      <Callout tone="info" action={{ label: t("page.verifyPhoneLink"), href: "/account#contact" }}>
        <span data-testid="worker-referral-verify-phone">{t("page.verifyPhone")}</span>
      </Callout>,
    );
  }

  return (
    <div className="space-y-6">
      {header}
      <div className="max-w-3xl">
        <WorkerReferralPanel view={view} t={t} locale={locale} action={getMyReferralLinkAction} safeLink={links.safeLink} moneyLink={links.moneyLink} />
      </div>
    </div>
  );
}
