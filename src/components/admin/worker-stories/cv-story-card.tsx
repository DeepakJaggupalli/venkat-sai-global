import { MessageSquareQuote, Send } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { SectionCard } from "@/components/shared/section-card";
import { logger } from "@/lib/logger";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { storyAdminPath, storyAskPath } from "@/modules/worker-stories/rules";
import { getCvStoryCard, type CvStoryCardData } from "@/modules/worker-stories/service";

import { StoryStatusBadge } from "./story-admin-card";

const LINK = "font-medium text-navy underline underline-offset-4";
const BUTTON =
  "inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-5 text-sm font-semibold text-foreground hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * "Worker story" on the CV page (candidates.manage): the worker's latest story with a link to it, and for a departed
 * worker without one, "Ask for a story on WhatsApp" through their check-in link (candidates.view_contact; the
 * number reveal is logged; needs safety check-ins on, as the link and the route do). Nothing while the stories switch
 * is off, for CVs that never travelled and have no story, or if loading fails.
 */
export async function CvStoryCard({ cvSubmissionId }: { cvSubmissionId: string }) {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, "candidates.manage")) return null;
  let data: CvStoryCardData | null;
  let checkinsOn: boolean;
  try {
    const on = await enabledFeatures();
    if (!on.has("site.worker_stories")) return null;
    checkinsOn = on.has("ops.worker_checkins");
    data = await getCvStoryCard(ctx, cvSubmissionId);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("CV story card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!data || (!data.story && !data.departed)) return null;
  const { story } = data;
  const active = story && story.status !== "rejected" && story.status !== "withdrawn";
  const canAsk = data.departed && !active;

  return (
    <SectionCard title="Worker story" icon={<MessageSquareQuote aria-hidden="true" />}>
      <div className="space-y-3 text-sm text-foreground" data-testid="cv-story-card">
        {story ? (
          <p className="flex flex-wrap items-center gap-2">
            <StoryStatusBadge story={story} />
            <Link href={storyAdminPath(story.id)} className={LINK}>
              Open the story
            </Link>
          </p>
        ) : (
          <p className="text-muted-foreground">No story yet. Workers who travelled can share one from their account or their check-in link.</p>
        )}
        {canAsk ? (
          !checkinsOn ? (
            <p className="text-muted-foreground">Asking on WhatsApp uses the worker&apos;s check-in link, and safety check-ins are switched off.</p>
          ) : !data.hasCheckinLink ? (
            <p className="text-muted-foreground">Check-in links are made after travel. You can ask for a story once the worker has one.</p>
          ) : data.canContact ? (
            <a href={storyAskPath(cvSubmissionId, "ask")} target="_blank" rel="noopener" className={BUTTON} data-testid="cv-story-ask">
              <Send className="size-4" aria-hidden="true" />
              Ask for a story on WhatsApp
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : (
            <p className="text-muted-foreground">Asking on WhatsApp needs the permission to view candidate contact details.</p>
          )
        ) : null}
      </div>
    </SectionCard>
  );
}
