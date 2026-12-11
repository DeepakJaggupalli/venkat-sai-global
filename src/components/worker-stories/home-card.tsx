import { MessageSquareQuote } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { PillLink, SectionCard } from "@/components/dashboard";
import { getLocale } from "@/i18n/server";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/modules/identity/session";
import { storyTranslator } from "@/modules/worker-stories/i18n";
import { TALENT_STORY_PATH } from "@/modules/worker-stories/rules";
import { storyHomeState } from "@/modules/worker-stories/worker";
import { enabledFeatures } from "@/modules/settings/feature-gate";

/**
 * People Portal home: "Share your story" for a placed worker (verified phone, CV at Departed) who has not written one,
 * or "Please check a small change to your story" while a suggested wording waits for them. Nothing otherwise, while
 * the switch is off or when loading fails. The page renders it for adults only.
 */
export async function StoryHomeCard({ user }: { user: SessionUser }) {
  let state: "share" | "confirm" | null;
  try {
    const on = await enabledFeatures();
    if (!on.has("site.worker_stories")) return null;
    state = await storyHomeState(user);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Worker story home card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!state) return null;
  const t = storyTranslator(await getLocale());
  return (
    <SectionCard title={t(`home.${state}.title`)} icon={MessageSquareQuote}>
      <div className="space-y-3" data-testid="story-home-card">
        <p className="text-sm text-muted-foreground">{t(`home.${state}.text`)}</p>
        <PillLink action={{ label: t(`home.${state}.button`), href: TALENT_STORY_PATH, variant: state === "confirm" ? "primary" : "secondary" }} />
      </div>
    </SectionCard>
  );
}
