import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { StoryWorkspace } from "@/components/worker-stories/story-workspace";
import { featureOn } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";
import { getStoryT } from "@/modules/worker-stories/i18n";
import { getStoryOwnerView } from "@/modules/worker-stories/worker";

import { requireOnboardedCandidate } from "../_lib/guard";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getStoryT();
  return { title: t("page.title") };
}

/**
 * People Portal "My story": a placed worker (CV at Departed, found ONLY through the account's verified phone) writes
 * their story, sees where it is, changes the name or photo choice, answers a suggested wording or removes it. Adults
 * only. While the switch is off the page exists only for a worker who has a story, so they can still remove it.
 */
export default async function TalentStoryPage() {
  const { user, gate } = await requireOnboardedCandidate();
  const [{ t, locale }, on] = await Promise.all([getStoryT(), featureOn("site.worker_stories")]);
  const view = gate.minor ? null : await getStoryOwnerView({ via: "portal", user, minor: false });
  if (!on && !view?.story) notFound();
  const header = <PageHeader title={t("page.title")} description={t("page.intro")} />;
  const notice = (body: ReactNode) => (
    <div className="space-y-6">
      {header}
      <div className="max-w-3xl">{body}</div>
    </div>
  );

  if (gate.minor || !view) {
    return notice(
      <Callout tone="info">
        <span data-testid="story-minor">{t("page.minor")}</span>
      </Callout>,
    );
  }
  if (view.reason === "verify_phone" && !view.story) {
    return notice(
      <Callout tone="info" action={{ label: t("page.verifyPhoneLink"), href: "/account#contact" }}>
        <span data-testid="story-verify-phone">{t("page.verifyPhone")}</span>
      </Callout>,
    );
  }
  const countries = view.eligible && on ? await countryOptions() : [];
  return (
    <div className="space-y-6">
      {header}
      <div className="max-w-3xl">
        <StoryWorkspace view={view} t={t} locale={locale} countries={countries} canWrite={on} />
      </div>
    </div>
  );
}
