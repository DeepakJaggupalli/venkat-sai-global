import { Route } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { PillLink, SectionCard } from "@/components/dashboard";
import { talentLinkOn } from "@/app/talent/_lib/link-features";
import { JourneySteps } from "@/components/public/how-it-works/journey-steps";
import type { Locale } from "@/i18n/config";
import type { TFunction } from "@/i18n/server";
import { logger } from "@/lib/logger";
import { journeyStepsLabels, journeyStepViews, journeyT } from "@/modules/how-it-works/i18n";
import { HOW_IT_WORKS_PATH, journeyLinkHref } from "@/modules/how-it-works/steps";
import type { JourneyStepView } from "@/modules/how-it-works/types";
import { enabledFeatures } from "@/modules/settings/feature-gate";

type CardData = { t: TFunction; steps: JourneyStepView[]; sendCv: boolean; page: boolean };

async function loadCard(locale: Locale): Promise<CardData | null> {
  try {
    const on = await enabledFeatures();
    if (!on.has("talent.how_it_works")) return null;
    const t = await journeyT(locale);
    return { t, steps: journeyStepViews(t, locale, on, { withLinks: false }), sendCv: talentLinkOn(on, "/send-cv"), page: talentLinkOn(on, HOW_IT_WORKS_PATH) };
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("How it works home card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
}

/**
 * People Portal home: the seven steps from applying to support abroad, for a worker who has not started (no CV sent
 * and no application). Nothing while talent.how_it_works is off, once the worker has started (their own progress
 * card takes over) or when loading fails. The page renders it for adults only.
 */
export async function HowItWorksCard({ started, locale }: { started: boolean; locale: Locale }) {
  if (started) return null;
  const data = await loadCard(locale);
  if (!data) return null;
  const { t, steps, sendCv, page } = data;
  return (
    <SectionCard title={t("portal.title")} description={t("portal.description")} icon={Route}>
      <div className="space-y-5" data-testid="talent-how-it-works">
        <JourneySteps steps={steps} variant="compact" layout="stack" labels={journeyStepsLabels(t)} />
        {sendCv || page ? (
          <div className="flex flex-wrap gap-2">
            {sendCv ? <PillLink action={{ label: t("portal.sendCv"), href: "/send-cv", variant: "primary" }} /> : null}
            {page ? (
              <PillLink action={{ label: t("portal.seeAll"), href: journeyLinkHref({ id: "page", href: HOW_IT_WORKS_PATH, lang: true }, locale), variant: sendCv ? "secondary" : "primary" }} />
            ) : null}
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}
