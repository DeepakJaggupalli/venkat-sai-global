import { Globe2, Send } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { StoryFlags, StoryStatusBadge } from "@/components/admin/worker-stories/story-admin-card";
import { ApproveForm, PlacementForm, ProposeForm, RejectForm, RemovePhotoButton, TypoForm } from "@/components/admin/worker-stories/story-forms";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { SocialPostedToCard } from "@/components/admin/social/posted-to-card";
import type { WorkerStoryLocale, WorkerStoryText } from "@/db/schema/worker-stories";
import { env } from "@/lib/env";
import { isUuid } from "@/modules/files/keys";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { tradePageOptions } from "@/modules/worker-stories/placement";
import { STORIES_ADMIN_PATH, storyAskPath, STORY_LOCALE_NAMES, STORY_PARTS, STORY_SOURCE_LABELS, storyTabOf } from "@/modules/worker-stories/rules";
import { getStoryForStaff } from "@/modules/worker-stories/service";

export const metadata: Metadata = { title: "Worker story" };

const PART_LABELS = { story: "Story", helped: "What helped me", advice: "My advice" } as const;

/** The worker's words, marked with their language (the English part labels are not). */
function StoryText({ text, locale, testId }: { text: WorkerStoryText; locale: WorkerStoryLocale; testId?: string }) {
  return (
    <div className="space-y-3" data-testid={testId}>
      {STORY_PARTS.map((part) =>
        text[part] ? (
          <div key={part}>
            <p className="text-sm font-semibold text-foreground">{PART_LABELS[part]}</p>
            <p lang={locale} dir="auto" className="mt-1 break-words whitespace-pre-line text-foreground">
              {text[part]}
            </p>
          </div>
        ) : null,
      )}
    </div>
  );
}

/**
 * /admin/reviews/stories/<id> (candidates.manage): the worker's words (in the language they wrote, with a badge),
 * the photo, the consent choices, warnings, the first words when staff edited, a suggestion's state and the actions
 * that apply in the story's state: approve with pages or reject, fix typing mistakes, suggest a change (before
 * approval only), pages of an approved story, remove the photo, and the WhatsApp ask to check a suggestion.
 */
export default async function WorkerStoryAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff("candidates.manage");
  await requireFeature("site.worker_stories");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const story = await getStoryForStaff(ctx, id);
  if (!story) notFound();
  const on = await enabledFeatures();
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const tradeOptions = tradePageOptions();
  const placement = { tradeOptions, countryPage: story.countryPage };
  // The approve form pre-ticks /stories and suggests the trade page and the country page.
  const firstPlacement = {
    onStoriesPage: true,
    onTradePage: Boolean(story.suggestedTradeSlug),
    tradeSlug: story.suggestedTradeSlug,
    onCountryPage: Boolean(story.countryPage),
    pinned: false,
  };
  // The ask route needs both switches (it links the worker to the story page of their check-in link).
  const canAskConfirm = story.status === "awaiting_worker" && staffCan(ctx, "candidates.view_contact") && on.has("ops.worker_checkins") && story.cv !== null;
  const backTab = storyTabOf({ ...story, ...story.placement });

  return (
    <div className="space-y-6">
      <PageHeader
        title={story.displayName ?? "Removed by the worker"}
        description={`${story.trade}${story.countryName ? ` · ${story.countryName}` : ""}`}
        backLink={{ href: `${STORIES_ADMIN_PATH}?tab=${backTab}`, label: "Worker stories" }}
        status={<StoryStatusBadge story={story} />}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {story.text ? (
            <SectionCard
              title="In the worker's words"
              action={
                <span className="inline-flex items-center gap-1.5 rounded-full bg-info-soft px-3 py-1 text-sm font-medium text-info" data-testid="story-language">
                  <Globe2 className="size-4" aria-hidden="true" />
                  Written in {STORY_LOCALE_NAMES[story.locale]}
                </span>
              }
            >
              <div className="space-y-4">
                <StoryFlags story={story} />
                {story.locale !== "en" ? <p className="text-sm text-muted-foreground">If you cannot read {STORY_LOCALE_NAMES[story.locale]} well, ask a colleague who can, or reject it. Never approve a story you could not check.</p> : null}
                <StoryText text={story.text} locale={story.locale} testId="story-text" />
                {story.editKind ? (
                  <p className="text-sm text-muted-foreground">
                    {story.editKind === "confirmed" ? "The worker agreed to a wording change" : "Spelling corrected by our office"} on <DateText value={story.editedAt} timeZone={timeZone} />.
                  </p>
                ) : null}
              </div>
            </SectionCard>
          ) : (
            <Callout tone="neutral" title="The worker removed this story">
              Its text, name and photo were deleted on <DateText value={story.withdrawnAt} timeZone={timeZone} />, and it was taken off every page. This short record is deleted automatically after a while.
            </Callout>
          )}

          {story.originalText ? (
            <SectionCard title="The worker's first words" description="As sent, before any change by our office. Only staff see this.">
              <StoryText text={story.originalText} locale={story.locale} />
            </SectionCard>
          ) : null}

          {story.status === "awaiting_worker" && story.proposedText ? (
            <SectionCard
              title="Suggested wording, waiting for the worker"
              description={`Sent ${story.proposedByName ? `by ${story.proposedByName} ` : ""}and shown to the worker. It goes live only if they agree; with no answer it comes back to To approve with their own words.`}
            >
              <div className="space-y-4">
                <StoryText text={story.proposedText} locale={story.locale} testId="story-proposed" />
                {story.hasAccount ? <p className="text-sm text-muted-foreground">The worker was told in their account.</p> : null}
                {canAskConfirm && story.cv ? (
                  <a
                    href={storyAskPath(story.cv.id, "confirm")}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-semibold text-white hover:bg-[#26262b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    data-testid="story-ask-confirm"
                  >
                    <Send className="size-4" aria-hidden="true" />
                    Ask the worker on WhatsApp
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ) : null}
                <RejectForm id={story.id} label="Reject" confirmText="The suggestion is closed and the story is not shown. You can approve it later from the Not shown tab." />
              </div>
            </SectionCard>
          ) : null}

          {story.proposalOutcome ? (
            <p className="text-sm text-muted-foreground" data-testid="story-proposal-outcome">
              The last suggested change was {story.proposalOutcome === "declined" ? "declined by the worker (they kept their own words)" : "not answered in time"}
              {story.proposalClosedAt ? (
                <>
                  {" "}
                  on <DateText value={story.proposalClosedAt} timeZone={timeZone} />
                </>
              ) : null}
              .
            </p>
          ) : null}

          {story.status === "pending" || story.status === "rejected" ? (
            <SectionCard title={story.status === "pending" ? "Approve or reject" : "Approve after all"} description="A story shows only on the pages you tick.">
              <div className="space-y-4">
                <ApproveForm id={story.id} label="Approve" defaults={firstPlacement} {...placement} />
                {story.status === "pending" ? (
                  <RejectForm id={story.id} label="Reject" confirmText="The story is not shown. You can still approve it later from the Not shown tab." />
                ) : null}
              </div>
            </SectionCard>
          ) : null}

          {story.status === "approved" ? (
            <SectionCard title="Pages" description="Where this story shows. Untick every page to keep it approved but hidden.">
              <div className="space-y-4">
                <PlacementForm id={story.id} defaults={story.placement} {...placement} />
                <RejectForm id={story.id} label="Take it down" confirmText="The story comes off every page at once and moves to Not shown. You can approve it again later." />
              </div>
            </SectionCard>
          ) : null}

          {story.text && (story.status === "pending" || story.status === "approved") ? (
            <SectionCard
              title="Fix typing mistakes"
              description="Spelling, case and punctuation only. Other words, numbers and words like 'not' are refused, but a one-letter change can still make a different word (hate, have): never use this to change what the worker meant. Suggest a change instead."
            >
              <TypoForm id={story.id} text={story.text} locale={story.locale} />
            </SectionCard>
          ) : null}

          {story.text && story.status === "pending" ? (
            <SectionCard title="Suggest a change" description="For anything more than spelling (for example an employer's name or a promise). The worker sees your wording and decides. Numbers cannot be added or changed.">
              <ProposeForm id={story.id} text={story.text} locale={story.locale} defaults={firstPlacement} {...placement} />
            </SectionCard>
          ) : null}
        </div>

        <aside className="space-y-6" aria-label="About this story">
          <SocialPostedToCard source={{ type: "worker_story", id: story.id }} canChoose />
          {story.photoUrl ? (
            <SectionCard title="Photo" description={story.showPhoto ? "The worker chose to show it." : "The worker chose not to show it."}>
              <div className="space-y-3">
                <Image src={story.photoUrl} alt={`Photo sent by ${story.displayName ?? "the worker"}`} width={320} height={320} unoptimized className="w-full rounded-xl border border-border object-cover" />
                <RemovePhotoButton id={story.id} />
              </div>
            </SectionCard>
          ) : null}
          <SectionCard title="Details">
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="font-semibold text-foreground">Sent</dt>
                <dd className="text-muted-foreground">
                  <DateText value={story.createdAt} mode="datetime" timeZone={timeZone} /> through the {STORY_SOURCE_LABELS[story.source]}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Permission to show it</dt>
                <dd className="text-muted-foreground">
                  {story.consentToPublish ? "Given" : "Withdrawn"} on <DateText value={story.consentedAt} timeZone={timeZone} /> (consent text {story.consentVersion})
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-foreground">Name shown as</dt>
                <dd className="text-muted-foreground">{story.nameStyle === "initials" ? "Initials" : "First name"}, made from the CV name</dd>
              </div>
              {story.publishedAt ? (
                <div>
                  <dt className="font-semibold text-foreground">First on the website</dt>
                  <dd className="text-muted-foreground">
                    <DateText value={story.publishedAt} timeZone={timeZone} />
                  </dd>
                </div>
              ) : null}
              {story.reviewedByName ? (
                <div>
                  <dt className="font-semibold text-foreground">Last decision</dt>
                  <dd className="text-muted-foreground">
                    {story.reviewedByName}, <DateText value={story.reviewedAt} timeZone={timeZone} />
                  </dd>
                </div>
              ) : null}
              {story.staffNote ? (
                <div>
                  <dt className="font-semibold text-foreground">Private note</dt>
                  <dd className="break-words whitespace-pre-line text-muted-foreground">{story.staffNote}</dd>
                </div>
              ) : null}
              {story.cv ? (
                <div>
                  <dt className="font-semibold text-foreground">CV</dt>
                  <dd>
                    <Link href={`/admin/cv-submissions/${story.cv.id}`} className="font-medium text-navy underline underline-offset-4">
                      {story.cv.name} ({story.cv.code})
                    </Link>
                  </dd>
                </div>
              ) : null}
            </dl>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
