import Image from "next/image";

import { intlLocale } from "@/components/jobs/labels";
import { Flag } from "@/components/public/flag";
import type { Locale } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { storyAnchor, storyPhotoPath } from "@/modules/worker-stories/rules";
import type { PublicStory } from "@/modules/worker-stories/types";

import { fillLabel, type StoryCardLabels } from "./labels";

/**
 * One worker story on the website: the optional photo (through the gated /stories/photo route, never a file URL),
 * the name the worker chose, trade and country, the three parts in the worker's own words (shown as written, in the
 * language they wrote in), the month it went on the website and a note when our office corrected spelling or the
 * worker agreed to a wording change. No ratings and no figures from our records.
 */
export function StoryCard({ story, labels, locale, className }: { story: PublicStory; labels: StoryCardLabels; locale: Locale; className?: string }) {
  const name = story.displayName;
  const month = new Intl.DateTimeFormat(intlLocale(locale), { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(story.publishedAt);
  const parts = [
    { key: "story", label: labels.partStory, text: story.story },
    { key: "helped", label: labels.partHelped, text: story.helped },
    { key: "advice", label: labels.partAdvice, text: story.advice },
  ].filter((p): p is { key: string; label: string; text: string } => Boolean(p.text));
  const headingId = `${storyAnchor(story.id)}-name`;
  return (
    <article id={storyAnchor(story.id)} aria-labelledby={headingId} className={cn("flex h-full scroll-mt-24 flex-col rounded-[20px] border border-border bg-white p-6 shadow-card", className)} data-testid="worker-story">
      <header className="flex items-center gap-4">
        {story.hasPhoto ? (
          <Image
            src={storyPhotoPath(story.id, "thumb")}
            alt={fillLabel(labels.photoAlt, { name })}
            width={64}
            height={64}
            unoptimized
            className="size-16 shrink-0 rounded-full border border-border object-cover"
          />
        ) : null}
        <div className="min-w-0">
          <h3 id={headingId} dir="auto" className="font-heading text-lg font-semibold break-words text-foreground">
            {name}
          </h3>
          <p className="mt-0.5 break-words text-sm text-muted-foreground">{story.trade}</p>
          {story.countryName ? (
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <Flag code={story.countryCode} />
              {story.countryName}
            </p>
          ) : null}
        </div>
      </header>
      {/* Only the worker's words carry their language: the part labels are in the page language. */}
      <div className="mt-5 flex-1 space-y-4">
        {parts.map((part) => (
          <div key={part.key}>
            <p className="text-sm font-semibold text-foreground">{part.label}</p>
            <p lang={story.locale} dir="auto" className="mt-1 text-base leading-7 break-words whitespace-pre-line text-foreground">
              {part.text}
            </p>
          </div>
        ))}
      </div>
      <footer className="mt-5 space-y-1 border-t border-border pt-4 text-sm text-muted-foreground">
        <p>
          <time dateTime={story.publishedAt.toISOString()}>{fillLabel(labels.sharedOn, { date: month })}</time>
          {" · "}
          {fillLabel(labels.ownWords, { name })}
        </p>
        {story.editKind === "typo" ? <p data-testid="story-edit-note">{labels.typoNote}</p> : null}
        {story.editKind === "confirmed" ? <p data-testid="story-edit-note">{fillLabel(labels.confirmedNote, { name })}</p> : null}
        {story.locale !== locale ? <p data-testid="story-written-in">{fillLabel(labels.writtenIn, { language: labels.languages[story.locale] })}</p> : null}
      </footer>
    </article>
  );
}
