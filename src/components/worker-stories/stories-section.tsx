import { MessageSquareQuote } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { CtaLink } from "@/components/public/cta-link";
import { Section, SectionHeading } from "@/components/public/section";
import { logger } from "@/lib/logger";
import { storyCardLabels, storyTranslator } from "@/modules/worker-stories/i18n";
import { countPublicStories, storiesForCountryPage, storiesForTradePage, type PublicStoryFilters } from "@/modules/worker-stories/queries";
import { STORIES_PATH, STORIES_SECTION_LIMIT, type StoryPlacement } from "@/modules/worker-stories/rules";
import type { PublicStory } from "@/modules/worker-stories/types";

import { StoryCard } from "./story-card";

type PagePlacement = Exclude<StoryPlacement, { kind: "stories" }>;

/** The /stories filter for the same trade or country (it lists only stories staff also placed on /stories). */
function storiesFilter(placement: PagePlacement): PublicStoryFilters {
  return placement.kind === "trade" ? { trade: placement.slug } : { country: placement.code };
}

function moreHref(placement: PagePlacement): string {
  return placement.kind === "trade" ? `${STORIES_PATH}?trade=${placement.slug}` : `${STORIES_PATH}?country=${placement.code}`;
}

/**
 * The worker stories staff placed on a trade page (/trade-jobs/<trade>) or a country page (/jobs-abroad/<country>),
 * with a link to more on /stories when /stories has any for the same trade or country. These pages are English.
 * Renders NOTHING while the switch is off, when there is no story for the page, or when loading fails, so pages can
 * include it unconditionally.
 */
export async function WorkerStoriesSection({ placement, heading, limit = STORIES_SECTION_LIMIT }: { placement: PagePlacement; heading: string; limit?: number }) {
  let stories: PublicStory[];
  let more: number;
  try {
    [stories, more] = await Promise.all([
      placement.kind === "trade" ? storiesForTradePage(placement.slug, limit) : storiesForCountryPage(placement.code, limit),
      countPublicStories(storiesFilter(placement)),
    ]);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Worker stories section failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!stories.length) return null;
  const t = storyTranslator("en");
  const labels = storyCardLabels(t);
  return (
    <Section id="worker-stories" tone="white" labelledBy="worker-stories-title" data-testid="worker-stories-section">
      <SectionHeading
        id="worker-stories-title"
        eyebrow={t("public.eyebrow")}
        title={heading}
        intro={t("public.honesty")}
        action={
          more > 0 ? (
            <CtaLink href={moreHref(placement)} cta="more_worker_stories" location="landing_worker_stories" variant="outline" arrow>
              {t("public.more")}
            </CtaLink>
          ) : undefined
        }
      />
      <ul className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3" aria-label={heading}>
        {stories.map((story) => (
          <li key={story.id}>
            <StoryCard story={story} labels={labels} locale="en" />
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * A small band on /success-stories linking to /stories. Renders nothing while the switch is off, when no story is on
 * /stories yet, or when loading fails.
 */
export async function StoriesLinkBand() {
  let total: number;
  try {
    total = await countPublicStories();
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Worker stories link band failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!total) return null;
  const t = storyTranslator("en");
  return (
    <div className="container-page py-8" data-testid="worker-stories-band">
      <section aria-labelledby="worker-stories-band-title" className="flex flex-col gap-4 rounded-3xl border border-border bg-surface-subtle p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <MessageSquareQuote aria-hidden="true" className="mt-1 size-6 shrink-0 text-teal-strong" />
          <div>
            <h2 id="worker-stories-band-title" className="font-heading text-lg font-semibold text-foreground">
              {t("public.band.title")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("public.band.text")}</p>
          </div>
        </div>
        <CtaLink href={STORIES_PATH} cta="worker_stories" location="success_stories_band" variant="outline" arrow>
          {t("public.band.button")}
        </CtaLink>
      </section>
    </div>
  );
}
