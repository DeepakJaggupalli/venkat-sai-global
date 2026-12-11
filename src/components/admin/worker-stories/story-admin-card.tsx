import { Camera, Globe2, Mail, TriangleAlert, Wallet } from "lucide-react";
import Link from "next/link";

import { Flag } from "@/components/public/flag";
import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import { storyAdminPath, STORY_LOCALE_NAMES, STORY_SOURCE_LABELS, STORY_STATUS_LABELS, STORY_STATUS_TONE } from "@/modules/worker-stories/rules";
import type { StaffStoryListItem } from "@/modules/worker-stories/types";

/** Status of a story for staff: "On the website" for an approved, placed story. */
export function StoryStatusBadge({ story }: { story: Pick<StaffStoryListItem, "status" | "live"> }) {
  if (story.status === "approved") return <StatusBadge tone={story.live ? "success" : "neutral"}>{story.live ? "On the website" : "Approved, not shown"}</StatusBadge>;
  return <StatusBadge tone={STORY_STATUS_TONE[story.status]}>{STORY_STATUS_LABELS[story.status]}</StatusBadge>;
}

/** Warnings to check before approving: contact details or money in the text. */
export function StoryFlags({ story }: { story: Pick<StaffStoryListItem, "mentionsContactDetails" | "mentionsMoney"> }) {
  if (!story.mentionsContactDetails && !story.mentionsMoney) return null;
  return (
    <ul className="flex flex-wrap gap-2 text-sm" aria-label="Check before approving">
      {story.mentionsContactDetails ? (
        <li className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1 font-medium text-warning-strong">
          <Mail className="size-4" aria-hidden="true" />
          Mentions a phone number, email or link
        </li>
      ) : null}
      {story.mentionsMoney ? (
        <li className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1 font-medium text-warning-strong">
          <Wallet className="size-4" aria-hidden="true" />
          Mentions pay, fees or money
        </li>
      ) : null}
    </ul>
  );
}

/** A story in the staff list: who (the name the worker chose), trade, country, language, source, dates and warnings. */
export function StoryAdminCard({ story, timeZone }: { story: StaffStoryListItem; timeZone?: string }) {
  const nameId = `story-${story.id}-name`;
  return (
    <article aria-labelledby={nameId} className="flex h-full flex-col gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5" data-testid="story-admin-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 id={nameId} className="font-heading text-lg font-semibold break-words text-foreground">
          <Link href={storyAdminPath(story.id)} className="underline-offset-4 hover:underline">
            {story.displayName ?? "Removed by the worker"}
          </Link>
        </h3>
        <StoryStatusBadge story={story} />
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        <span>{story.trade}</span>
        {story.countryName ? (
          <>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Flag code={story.countryCode} />
              {story.countryName}
            </span>
          </>
        ) : null}
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5">
          <Globe2 className="size-3.5" aria-hidden="true" />
          Written in {STORY_LOCALE_NAMES[story.locale]}
        </span>
        {story.hasPhoto ? (
          <>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <Camera className="size-3.5" aria-hidden="true" />
              Photo
            </span>
          </>
        ) : null}
      </p>
      {story.excerpt ? (
        <p lang={story.locale} dir="auto" className="line-clamp-4 text-sm break-words whitespace-pre-line text-foreground">
          {story.excerpt}
        </p>
      ) : (
        <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <TriangleAlert className="size-4" aria-hidden="true" />
          The text, name and photo were deleted when the worker removed the story.
        </p>
      )}
      <StoryFlags story={story} />
      <p className="mt-auto text-xs text-muted-foreground">
        Sent <DateText value={story.createdAt} timeZone={timeZone} /> through the {STORY_SOURCE_LABELS[story.source]}
        {story.publishedAt ? (
          <>
            {" "}
            · On the website since <DateText value={story.publishedAt} timeZone={timeZone} />
          </>
        ) : null}
        {story.withdrawnAt ? (
          <>
            {" "}
            · Removed <DateText value={story.withdrawnAt} timeZone={timeZone} />
          </>
        ) : null}
      </p>
    </article>
  );
}
