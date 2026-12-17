import type { Locale } from "@/i18n/config";
import { journeyStepsLabels, journeyStepViews, journeyT } from "@/modules/how-it-works/i18n";
import { HOW_IT_WORKS_PATH, journeyLinkHref } from "@/modules/how-it-works/steps";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { CtaLink } from "../cta-link";
import type { LinkCheck } from "../link-check";
import { Section, SectionHeading, type SectionTone } from "../section";
import { JourneySteps } from "./journey-steps";

export { isJourneyLocale } from "@/modules/how-it-works/steps";

type Props = {
  tone?: SectionTone;
  /** CMS heading and intro of the homepage "candidates" block (used when set). */
  heading?: string | null;
  intro?: string | null;
  locale: Locale;
  linkOn: LinkCheck;
};

/**
 * Homepage workers section in the seven-step look (switch site.how_it_works_home; the page keeps the previous
 * five-step section while it is off and for Odia and Arabic). "See every step" while /how-it-works is on, "Send your
 * CV" while quick apply is on.
 */
export async function HomeJourneySection({ tone = "white", heading, intro, locale, linkOn }: Props) {
  const [t, on] = await Promise.all([journeyT(locale), enabledFeatures()]);
  const steps = journeyStepViews(t, locale, on, { withLinks: false });
  const showPage = linkOn(HOW_IT_WORKS_PATH);
  const showSendCv = linkOn("/send-cv");
  return (
    <Section tone={tone} labelledBy="home-journey-title" data-testid="home-journey">
      <div data-reveal>
        <SectionHeading id="home-journey-title" eyebrow={t("home.eyebrow")} title={heading || t("home.title")} intro={intro || t("home.intro")} />
      </div>
      <JourneySteps steps={steps} variant="compact" layout="rail" labels={journeyStepsLabels(t)} className="mt-12" />
      {showPage || showSendCv ? (
        <div className="mt-12 flex flex-wrap gap-3">
          {showSendCv ? (
            <CtaLink href="/send-cv" cta="journey_send_cv" location="home_journey" variant="primary" arrow className="min-h-12 px-6 text-[15px]">
              {t("home.sendCv")}
            </CtaLink>
          ) : null}
          {showPage ? (
            <CtaLink
              href={journeyLinkHref({ id: "page", href: HOW_IT_WORKS_PATH, lang: true }, locale)}
              cta="journey_see_steps"
              location="home_journey"
              variant={showSendCv ? "outline" : "primary"}
              arrow
              className="min-h-12 px-6 text-[15px]"
            >
              {t("home.seeAll")}
            </CtaLink>
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}
