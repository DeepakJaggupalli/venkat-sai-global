import { MessageSquareQuote } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import type { Locale } from "@/i18n/config";
import { logger } from "@/lib/logger";
import { storyTranslator } from "@/modules/worker-stories/i18n";
import { checkinStoryPath, STORY_CHECKIN_MIN_DAY } from "@/modules/worker-stories/rules";
import { checkinHasStory } from "@/modules/worker-stories/worker";
import { enabledFeatures } from "@/modules/settings/feature-gate";

/**
 * "Share your story" on the worker's private check-in page from the 30-day check-in on (or whenever the CV already
 * has a story), linking to the story page of the same check-in code in the page's language. Nothing while the switch
 * is off or if loading fails. Always optional wording.
 */
export async function StoryCheckinCard({ code, locale, dayMark }: { code: string; locale: Locale; dayMark: number }) {
  let hasStory: boolean | null;
  try {
    const on = await enabledFeatures();
    if (!on.has("site.worker_stories")) return null;
    hasStory = await checkinHasStory(code);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Worker story check-in card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (hasStory === null || (!hasStory && dayMark < STORY_CHECKIN_MIN_DAY)) return null;
  const t = storyTranslator(locale);
  return (
    <section aria-labelledby="story-link-title" className="space-y-3 rounded-3xl border border-border bg-white p-5" data-testid="story-checkin-card">
      <h2 id="story-link-title" className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <MessageSquareQuote aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
        {t("checkin.title")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("checkin.text")}</p>
      <Link
        href={checkinStoryPath(code, locale)}
        className="inline-flex min-h-12 items-center justify-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {hasStory ? t("checkin.see") : t("checkin.button")}
      </Link>
    </section>
  );
}
