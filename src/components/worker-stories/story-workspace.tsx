import { intlLocale } from "@/components/jobs/labels";
import { Callout } from "@/components/shared/callout";
import type { Locale } from "@/i18n/config";
import type { TFunction } from "@/i18n/server";
import { myStoryLabels, storyFormLabels } from "@/modules/worker-stories/i18n";
import { storyViewHref } from "@/modules/worker-stories/rules";
import type { OwnStory, StoryOwnerView } from "@/modules/worker-stories/types";

import { MyStoryPanel } from "./my-story-panel";
import { StoryForm, type StoryFormVia } from "./story-form";

type Option = { value: string; label: string };

function statusKey(story: OwnStory): string {
  if (story.status === "approved") return story.live ? "status.approved_live" : "status.approved_hidden";
  return `status.${story.status}`;
}

/**
 * The worker's story page body, shared by /talent/story and /checkin/<code>/story: their latest story (status,
 * words, choices, a suggestion to answer, removal) and the form when they may send one. `canWrite` is false while a
 * switch the page needs is off: then only an existing story shows, with nothing but its removal, which always works.
 */
export function StoryWorkspace({ view, t, locale, countries, canWrite }: { view: StoryOwnerView; t: TFunction; locale: Locale; countries: Option[]; canWrite: boolean }) {
  const via: StoryFormVia = view.via === "checkin" && view.code ? { via: "checkin", code: view.code } : { via: "portal" };
  const story = view.story;
  const sentOn = story ? new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(story.createdAt) : "";
  const showForm = canWrite && view.eligible;
  return (
    <div className="space-y-6">
      {story ? (
        <MyStoryPanel
          story={story}
          labels={myStoryLabels(t, { sentOn, names: view.names })}
          statusText={t(statusKey(story))}
          via={via}
          lang={locale}
          viewHref={story.view ? storyViewHref(story.id, story.view, locale) : null}
          canChange={canWrite}
        />
      ) : null}
      {showForm ? (
        <section className="space-y-3">
          {story ? <h2 className="font-heading text-xl font-semibold text-foreground">{t("page.newStory")}</h2> : null}
          <StoryForm labels={storyFormLabels(t, view.names)} via={via} lang={locale} defaults={view.defaults} countries={countries} />
        </section>
      ) : null}
      {!story && !showForm ? (
        <Callout tone="info">
          <span data-testid="story-not-eligible">{t(!canWrite ? "page.off" : view.reason === "minor" ? "page.minor" : "page.notEligible")}</span>
        </Callout>
      ) : null}
    </div>
  );
}
