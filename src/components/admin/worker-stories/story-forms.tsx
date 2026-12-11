"use client";

import { Check, ImageOff, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useId, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormErrorAlert, FormField, SubmitButton, fieldErrorsFor, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Textarea } from "@/components/ui/textarea";
import type { WorkerStoryLocale, WorkerStoryText } from "@/db/schema/worker-stories";
import type { ActionResult, ActionState } from "@/lib/actions";
import { decideStoryAction, fixStoryTyposAction, proposeStoryWordingAction, removeStoryPhotoAction, setStoryPlacementAction } from "@/modules/worker-stories/actions";
import type { TradePageOption } from "@/modules/worker-stories/placement";
import { changedWords, STORY_MAX, STORY_PART_MAX, STORY_PARTS, STORY_STAFF_NOTE_MAX, type StoryPart } from "@/modules/worker-stories/rules";

const SELECT =
  "h-11 w-full rounded-lg border border-input bg-white px-3 text-base text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive";
const CHECK = "mt-0.5 size-5 shrink-0 rounded border-input accent-[var(--brand-navy)]";
const SUBMIT = "h-auto min-h-11 rounded-full px-5 font-semibold";

const PART_LABELS: Record<StoryPart, string> = { story: "Story", helped: "What helped me", advice: "My advice" };

export type PlacementDefaults = { onStoriesPage: boolean; onTradePage: boolean; tradeSlug: string | null; onCountryPage: boolean; pinned: boolean };

type PlacementProps = {
  defaults: PlacementDefaults;
  tradeOptions: TradePageOption[];
  /** The country page of the story's country, when there is one. */
  countryPage: { name: string } | null;
};

/** Where the story shows: /stories (optionally first), one trade page and the country page. */
function PlacementFields({ defaults, tradeOptions, countryPage, state }: PlacementProps & { state: ActionState<unknown> }) {
  const id = useId();
  const tradeErrors = fieldErrorsFor(state, "tradeSlug");
  const countryErrors = fieldErrorsFor(state, "onCountryPage");
  return (
    <fieldset className="space-y-3 rounded-xl border border-border p-4">
      <legend className="px-1 text-sm font-semibold text-foreground">Show it on</legend>
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" name="onStoriesPage" value="true" defaultChecked={defaults.onStoriesPage} className={CHECK} />
        <span>The Worker stories page (/stories)</span>
      </label>
      <label className="flex items-start gap-3 pl-8 text-sm">
        <input type="checkbox" name="pinned" value="true" defaultChecked={defaults.pinned} className={CHECK} />
        <span>Show it first on that page</span>
      </label>
      <div className="space-y-2" data-field-name="tradeSlug">
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="onTradePage" value="true" defaultChecked={defaults.onTradePage} className={CHECK} />
          <span>A trade page</span>
        </label>
        <label htmlFor={`${id}-trade`} className="sr-only">
          Trade page
        </label>
        <select
          id={`${id}-trade`}
          name="tradeSlug"
          defaultValue={defaults.tradeSlug ?? ""}
          aria-invalid={tradeErrors ? true : undefined}
          aria-describedby={tradeErrors ? `${id}-trade-error` : undefined}
          className={`${SELECT} ml-8 max-w-[calc(100%-2rem)] sm:max-w-sm`}
        >
          <option value="">Choose a trade page</option>
          {tradeOptions.map((o) => (
            <option key={o.slug} value={o.slug}>
              {o.name}
            </option>
          ))}
        </select>
        {tradeErrors ? (
          <p id={`${id}-trade-error`} className="pl-8 text-sm font-medium text-danger-strong">
            {tradeErrors[0]}
          </p>
        ) : null}
      </div>
      {countryPage ? (
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="onCountryPage" value="true" defaultChecked={defaults.onCountryPage} className={CHECK} />
          <span>The country page ({countryPage.name})</span>
        </label>
      ) : (
        <p className="text-sm text-muted-foreground">The story&apos;s country has no country page.</p>
      )}
      {countryErrors ? <p className="text-sm font-medium text-danger-strong">{countryErrors[0]}</p> : null}
    </fieldset>
  );
}

type StoryFormAction<T> = (prev: ActionState<T>, formData: FormData) => Promise<ActionResult<T>>;

/**
 * The action with its success toast shown as soon as the server answers. Approving and suggesting a change replace
 * their form: the refreshed page arrives in the same render as the result, so useActionToast in the form never runs.
 */
function toastWhenDone<T>(action: StoryFormAction<T>): StoryFormAction<T> {
  return async (prev, formData) => {
    const result = await action(prev, formData);
    if (result.ok && result.message) toast.success(result.message);
    return result;
  };
}

const approveStoryAction = toastWhenDone(decideStoryAction);
const proposeWordingAction = toastWhenDone(proposeStoryWordingAction);

/** Approve (also undoes a rejection) with the pages it shows on, and an optional private note. */
export function ApproveForm({ id, label, ...placement }: PlacementProps & { id: string; label: string }) {
  const [state, formAction] = useActionState(approveStoryAction, null);
  return (
    <form action={formAction} onResetCapture={keepFormValues} className="space-y-4" data-testid="story-approve-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="decision" value="approve" />
      <PlacementFields {...placement} state={state} />
      <FormField label="Private note" name="staffNote" optional state={state} hint="Only staff see it.">
        <Textarea rows={2} maxLength={STORY_STAFF_NOTE_MAX} />
      </FormField>
      <SubmitButton pendingLabel="Saving…" className={SUBMIT} data-testid="story-approve">
        <Check aria-hidden="true" />
        {label}
      </SubmitButton>
    </form>
  );
}

/** Reject, or take an approved story off every page, with a private note why. */
export function RejectForm({ id, label, confirmText }: { id: string; label: string; confirmText: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-5 font-semibold text-foreground hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          data-testid="story-reject"
        >
          <X className="size-4" aria-hidden="true" />
          {label}
        </button>
      }
      title={`${label}?`}
      description={confirmText}
      confirmLabel={label}
      variant="destructive"
      onConfirm={(formData) => decideStoryAction(null, formData)}
      onSuccess={() => router.refresh()}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="decision" value="reject" />
      <FormField label="Private note (why)" name="staffNote" optional hint="Only staff see it. The worker is not told.">
        <Textarea rows={2} maxLength={STORY_STAFF_NOTE_MAX} />
      </FormField>
    </ConfirmDialog>
  );
}

/** Pages of an approved story. */
export function PlacementForm({ id, ...placement }: PlacementProps & { id: string }) {
  const [state, formAction] = useActionState(setStoryPlacementAction, null);
  useActionToast(state);
  return (
    <form action={formAction} onResetCapture={keepFormValues} className="space-y-4" data-testid="story-placement-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="id" value={id} />
      <PlacementFields {...placement} state={state} />
      <SubmitButton pendingLabel="Saving…" variant="outline" className={SUBMIT}>
        Save pages
      </SubmitButton>
    </form>
  );
}

/** The three text parts, prefilled, with a live list of the words that differ from the worker's. */
function TextFields({ text, locale, state }: { text: WorkerStoryText; locale: WorkerStoryLocale; state: ActionState<unknown> }) {
  const [draft, setDraft] = useState<WorkerStoryText>(text);
  const changes = STORY_PARTS.flatMap((part) => changedWords(text[part], draft[part]).map((c) => ({ part, ...c })));
  return (
    <div className="space-y-4">
      {STORY_PARTS.map((part) => (
        <FormField key={part} label={PART_LABELS[part]} name={part} required={part === "story"} optional={part !== "story"} state={state}>
          <Textarea
            rows={part === "story" ? 8 : 3}
            maxLength={part === "story" ? STORY_MAX : STORY_PART_MAX}
            lang={locale}
            dir="auto"
            defaultValue={text[part] ?? ""}
            onChange={(e) => setDraft((d) => ({ ...d, [part]: e.target.value }))}
          />
        </FormField>
      ))}
      <div aria-live="polite" className="rounded-xl bg-surface-subtle p-3 text-sm">
        {changes.length ? (
          <>
            <p className="font-semibold text-foreground">Changed words ({changes.length})</p>
            {/* Only the worker's words carry the story's language; the labels and placeholders are English. */}
            <ul className="mt-1 space-y-0.5">
              {changes.slice(0, 30).map((c, i) => (
                <li key={`${c.part}-${i}`}>
                  <span className="text-muted-foreground">{PART_LABELS[c.part]}:</span>{" "}
                  {c.from ? (
                    <del lang={locale} className="text-danger-strong">
                      {c.from}
                    </del>
                  ) : (
                    <span className="text-muted-foreground">(none)</span>
                  )}{" "}
                  →{" "}
                  {c.to ? (
                    <ins lang={locale} className="text-success-strong no-underline">
                      {c.to}
                    </ins>
                  ) : (
                    <span className="text-muted-foreground">(removed)</span>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-muted-foreground">No changes yet.</p>
        )}
      </div>
    </div>
  );
}

/** Fix typing mistakes only: the server refuses other words, numbers and negations (see isTypoOnlyText). */
export function TypoForm({ id, text, locale }: { id: string; text: WorkerStoryText; locale: WorkerStoryLocale }) {
  const [state, formAction] = useActionState(fixStoryTyposAction, null);
  useActionToast(state);
  return (
    <form action={formAction} onResetCapture={keepFormValues} className="space-y-4" data-testid="story-typo-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="id" value={id} />
      <TextFields text={text} locale={locale} state={state} />
      <SubmitButton pendingLabel="Saving…" variant="outline" className={SUBMIT} data-testid="story-typo-save">
        Save spelling fixes
      </SubmitButton>
    </form>
  );
}

/** Suggest a wording change (before approval): it goes live only after the worker agrees. */
export function ProposeForm({ id, text, locale, ...placement }: PlacementProps & { id: string; text: WorkerStoryText; locale: WorkerStoryLocale }) {
  const [state, formAction] = useActionState(proposeWordingAction, null);
  return (
    <form action={formAction} onResetCapture={keepFormValues} className="space-y-4" data-testid="story-propose-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="id" value={id} />
      <TextFields text={text} locale={locale} state={state} />
      <p className="text-sm text-muted-foreground">If the worker agrees, the story is approved and shows on these pages:</p>
      <PlacementFields {...placement} state={state} />
      <SubmitButton pendingLabel="Sending…" variant="outline" className={SUBMIT} data-testid="story-propose">
        Send the suggestion to the worker
      </SubmitButton>
    </form>
  );
}

/** Remove the photo (another person in it, a document). */
export function RemovePhotoButton({ id }: { id: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-5 text-sm font-semibold text-foreground hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          data-testid="story-remove-photo"
        >
          <ImageOff className="size-4" aria-hidden="true" />
          Remove photo
        </button>
      }
      title="Remove this photo?"
      description="It is deleted at once and the story shows without a photo. The worker cannot add it back."
      confirmLabel="Remove photo"
      variant="destructive"
      onConfirm={() => removeStoryPhotoAction({ id })}
      onSuccess={() => router.refresh()}
    />
  );
}
