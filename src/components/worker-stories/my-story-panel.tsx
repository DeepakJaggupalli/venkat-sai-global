"use client";

import { Check, ExternalLink, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useMemo, useRef } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormErrorAlert, SubmitButton, fieldErrorsFor } from "@/components/shared/form";
import type { Locale } from "@/i18n/config";
import type { ActionState } from "@/lib/actions";
import { STORY_PARTS } from "@/modules/worker-stories/rules";
import type { OwnStory } from "@/modules/worker-stories/types";
import { answerStoryWordingAction, setStoryChoicesAction, withdrawStoryAction } from "@/modules/worker-stories/worker-actions";

import { localisedStoryFailure, type MyStoryLabels } from "./labels";
import { NameStyleChoice, type StoryFormVia } from "./story-form";

const PILL =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-5 [&_svg]:shrink-0";
const LIGHT = `${PILL} border border-border bg-white text-foreground hover:bg-surface-subtle`;

/** Hidden fields every worker action needs (who is writing and which story). */
function Hidden({ via, storyId, lang }: { via: StoryFormVia; storyId: string; lang: Locale }) {
  return (
    <>
      <input type="hidden" name="via" value={via.via} />
      {via.via === "checkin" ? <input type="hidden" name="code" value={via.code} /> : null}
      <input type="hidden" name="storyId" value={storyId} />
      <input type="hidden" name="lang" value={lang} />
    </>
  );
}

/** Toast a success once per submission (the server already refreshed the page). */
function useDone<T>(state: ActionState<T>, message: string | ((state: ActionState<T>) => string)): void {
  const handled = useRef(state);
  useEffect(() => {
    if (!state?.ok || state === handled.current) return;
    handled.current = state;
    toast.success(typeof message === "string" ? message : message(state));
  }, [state, message]);
}

/**
 * The worker's own story (People Portal or check-in link): where it is, the words they sent, a suggested wording to
 * agree to or refuse, the name and photo choices (effective at once) and "Remove my story", which erases the text,
 * the name and the photo after a confirmation. While `canChange` is false (a switch the page needs is off) only the
 * removal is offered. Every message is in the page language; the worker's words are marked with their language.
 */
export function MyStoryPanel({
  story,
  labels,
  statusText,
  via,
  lang,
  viewHref,
  canChange,
}: {
  story: OwnStory;
  labels: MyStoryLabels;
  statusText: string;
  via: StoryFormVia;
  lang: Locale;
  viewHref: string | null;
  canChange: boolean;
}) {
  const id = useId();
  // The answer to a suggestion is kept here: the refreshed page removes the suggestion's section in the same render
  // as the result, so a toast from that section would never show.
  const [answer, answerAction] = useActionState(answerStoryWordingAction, null);
  useDone(answer, (s) => (s?.ok && s.data?.status === "approved" ? labels.confirm.agreed : labels.confirm.kept));
  const withdrawn = story.status === "withdrawn";
  const confirming = canChange && story.status === "awaiting_worker" && Boolean(story.text && story.proposedText);
  return (
    <div className="space-y-6" data-testid="my-story-panel">
      <section aria-labelledby={`${id}-status`} className="space-y-2 rounded-2xl border border-border bg-white p-5 sm:p-6">
        <h2 id={`${id}-status`} className="font-heading text-xl font-semibold text-foreground">
          {labels.statusTitle}
        </h2>
        <p className="text-base text-foreground" data-testid="my-story-status">
          {statusText}
        </p>
        <p className="text-sm text-muted-foreground">{labels.sentOn}</p>
        {viewHref ? (
          <Link href={viewHref} className="inline-flex items-center gap-2 text-sm font-semibold text-teal-strong underline-offset-4 hover:underline">
            <ExternalLink className="size-4" aria-hidden="true" />
            {labels.view}
          </Link>
        ) : null}
      </section>

      {confirming ? <ConfirmWording story={story} labels={labels} via={via} lang={lang} answer={answer} formAction={answerAction} /> : null}

      {story.text && !confirming ? (
        <section aria-labelledby={`${id}-words`} className="space-y-3 rounded-2xl border border-border bg-white p-5 sm:p-6">
          <h2 id={`${id}-words`} className="font-heading text-lg font-semibold text-foreground">
            {labels.yourWords}
          </h2>
          <div className="space-y-3">
            {STORY_PARTS.map((part) =>
              story.text?.[part] ? (
                <div key={part}>
                  <p className="text-sm font-semibold text-foreground">{labels.parts[part]}</p>
                  <p lang={story.locale} dir="auto" className="mt-1 break-words whitespace-pre-line text-foreground">
                    {story.text[part]}
                  </p>
                </div>
              ) : null,
            )}
          </div>
        </section>
      ) : null}

      {withdrawn || !canChange ? null : <ChoicesForm story={story} labels={labels} via={via} lang={lang} />}
      {withdrawn ? null : <WithdrawButton story={story} labels={labels} via={via} lang={lang} />}
    </div>
  );
}

/** "Our office suggests this change": before and after per part, then Agree or Keep my words (answered through MyStoryPanel). */
function ConfirmWording({
  story,
  labels,
  via,
  lang,
  answer,
  formAction,
}: {
  story: OwnStory;
  labels: MyStoryLabels;
  via: StoryFormVia;
  lang: Locale;
  answer: ActionState<{ status: string }>;
  formAction: (formData: FormData) => void;
}) {
  const id = useId();
  // Same object until the result changes, so the error alert does not take focus again on every render.
  const state = useMemo(() => localisedStoryFailure(answer, labels.errors), [answer, labels.errors]);
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-4 rounded-2xl border-2 border-teal bg-white p-5 sm:p-6" data-testid="story-confirm">
      <div>
        <h2 id={`${id}-title`} className="font-heading text-xl font-semibold text-foreground">
          {labels.confirm.title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{labels.confirm.intro}</p>
      </div>
      <FormErrorAlert state={state} title={labels.errorsTitle} />
      <div className="space-y-4">
        {STORY_PARTS.map((part) => {
          const before = story.text?.[part] ?? "";
          const after = story.proposedText?.[part] ?? "";
          if (!before && !after) return null;
          return (
            <div key={part} className="space-y-2">
              <p className="text-sm font-semibold text-foreground">{labels.parts[part]}</p>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-xl bg-surface-subtle p-3">
                  <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{labels.confirm.before}</p>
                  <p lang={story.locale} dir="auto" className="mt-1 break-words whitespace-pre-line text-foreground">
                    {before}
                  </p>
                </div>
                <div className="rounded-xl bg-teal-soft p-3">
                  <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{labels.confirm.after}</p>
                  <p lang={story.locale} dir="auto" className="mt-1 break-words whitespace-pre-line text-foreground">
                    {after}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <form action={formAction} className="flex flex-col gap-3 sm:flex-row">
        <Hidden via={via} storyId={story.id} lang={lang} />
        <SubmitButton name="decision" value="accept" className="h-auto min-h-12 rounded-full px-6 text-base font-semibold" data-testid="story-confirm-agree">
          <Check aria-hidden="true" />
          {labels.confirm.agree}
        </SubmitButton>
        <SubmitButton name="decision" value="decline" variant="outline" indicator={false} className="h-auto min-h-12 rounded-full px-6 text-base font-semibold" data-testid="story-confirm-keep">
          {labels.confirm.keep}
        </SubmitButton>
      </form>
    </section>
  );
}

/** How the name shows and whether the photo shows, effective at once. */
function ChoicesForm({ story, labels, via, lang }: { story: OwnStory; labels: MyStoryLabels; via: StoryFormVia; lang: Locale }) {
  const id = useId();
  const [raw, formAction] = useActionState(setStoryChoicesAction, null);
  // Same object until the result changes, so the error alert does not take focus again on every render.
  const state = useMemo(() => localisedStoryFailure(raw, labels.errors), [raw, labels.errors]);
  useDone(raw, labels.choices.saved);
  return (
    <section aria-labelledby={`${id}-title`} className="rounded-2xl border border-border bg-white p-5 sm:p-6">
      <h2 id={`${id}-title`} className="font-heading text-lg font-semibold text-foreground">
        {labels.choices.title}
      </h2>
      <form action={formAction} className="mt-4 space-y-4" data-testid="story-choices">
        <FormErrorAlert state={state} title={labels.errorsTitle} />
        <Hidden via={via} storyId={story.id} lang={lang} />
        <NameStyleChoice labels={labels.choices} errors={fieldErrorsFor(state, "nameStyle")} defaultValue={story.nameStyle} />
        {story.hasPhoto ? (
          <label className="flex min-h-11 cursor-pointer items-start gap-3">
            <input type="checkbox" name="showPhoto" value="true" defaultChecked={story.showPhoto} className="mt-0.5 size-6 shrink-0 rounded border-input accent-[var(--brand-navy)]" />
            <span className="text-base font-medium leading-snug text-foreground">{labels.choices.showPhoto}</span>
          </label>
        ) : (
          <p className="text-sm text-muted-foreground">{labels.choices.noPhoto}</p>
        )}
        <SubmitButton pendingLabel={labels.choices.saving} variant="outline" className="h-auto min-h-12 rounded-full px-6 text-base font-semibold">
          {labels.choices.save}
        </SubmitButton>
      </form>
    </section>
  );
}

/** "Remove my story" with a confirmation that says what is deleted. */
function WithdrawButton({ story, labels, via, lang }: { story: OwnStory; labels: MyStoryLabels; via: StoryFormVia; lang: Locale }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <button type="button" className={LIGHT} data-testid="story-withdraw">
          <Trash2 aria-hidden="true" />
          {labels.withdraw.button}
        </button>
      }
      title={labels.withdraw.title}
      description={labels.withdraw.body}
      confirmLabel={labels.withdraw.confirm}
      cancelLabel={labels.withdraw.cancel}
      pendingLabel={labels.withdraw.pending}
      variant="destructive"
      successMessage={labels.withdraw.done}
      onConfirm={async (formData) => localisedStoryFailure(await withdrawStoryAction(null, formData), labels.errors)}
      onSuccess={() => router.refresh()}
    >
      <Hidden via={via} storyId={story.id} lang={lang} />
      <input type="hidden" name="confirm" value="yes" />
    </ConfirmDialog>
  );
}
