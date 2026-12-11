"use client";

import { CalendarPlus } from "lucide-react";
import { useActionState, useState } from "react";

import { ActionButton } from "@/components/admin/action-button";
import { CopyButton } from "@/components/shared/copy-button";
import { DateText } from "@/components/shared/date-text";
import { fieldErrorsFor, FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { SectionCard } from "@/components/shared/section-card";
import { TONE_STYLES } from "@/components/shared/tones";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionState } from "@/lib/actions";
import { cn } from "@/lib/utils";
import { newCalendarLinkAction, saveCalendarLinkAction, stopCalendarLinkAction } from "@/modules/office-calendar/actions";
import type { CalendarType, OwnFeedState } from "@/modules/office-calendar/types";

type Option = { value: CalendarType; label: string };

type Props = {
  feed: OwnFeedState;
  /** Kinds the person may put in a link (what they can see, without help requests). */
  options: Option[];
  timeZone: string;
};

/**
 * The staff member's own calendar link: make it (choose the kinds), copy it, open it in a calendar app, change the
 * kinds (same link), make a new link (the old one stops) or stop it. A stopped or expired link can be made again.
 */
export function FeedLinkPanel({ feed, options, timeZone }: Props) {
  // The form remounts when the saved link changes (its ticks start again from the saved kinds), and a save that makes
  // or changes a link arrives together with that change. The result lives here, so the remount cannot drop it before
  // its toast shows.
  const [state, formAction] = useActionState(saveCalendarLinkAction, null);
  useActionToast(state);
  return (
    <SectionCard title="Your calendar link" description="Add the office calendar to Google Calendar, Outlook or your iPhone. It shows reference codes and kinds of dates, never names.">
      <div className="space-y-5" data-testid="feed-link-panel" data-state={feed.state}>
        {feed.state === "active" ? <ActiveLink feed={feed} timeZone={timeZone} /> : null}
        {feed.state === "expired" ? (
          <p className="text-sm text-muted-foreground">
            Your link stopped working on <DateText value={feed.worksUntil ?? null} timeZone={timeZone} />. Make a new one below and add it to your calendar app again.
          </p>
        ) : null}
        {feed.state === "stopped" ? (
          <p className="text-sm text-muted-foreground" data-testid="feed-stopped">
            Your link was stopped on <DateText value={feed.stoppedAt ?? null} timeZone={timeZone} />
            {feed.stoppedByAdmin && feed.stoppedByName ? ` by ${feed.stoppedByName}` : ""}. Make a new one below if you need it again.
          </p>
        ) : null}
        {feed.state === "none" ? (
          <p className="text-sm text-muted-foreground">You have no calendar link yet. Choose what it carries and make it. Only you get this link.</p>
        ) : null}
        <FeedTypesForm
          key={`${feed.state}:${feed.types.join(",")}`}
          state={state}
          formAction={formAction}
          options={options}
          defaults={feed.state === "none" ? options.map((o) => o.value) : feed.types}
          submitLabel={feed.state === "active" ? "Save" : "Make my link"}
          hint={feed.state === "active" ? "Saving keeps the same link." : undefined}
        />
      </div>
    </SectionCard>
  );
}

function ActiveLink({ feed, timeZone }: { feed: OwnFeedState; timeZone: string }) {
  const url = feed.url ?? "";
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Input readOnly value={url} aria-label="Your calendar link" data-testid="feed-url" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <CopyButton value={url} label="calendar link" showLabel variant="outline" size="sm" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {feed.webcalUrl ? (
          <Button asChild variant="outline" size="sm">
            <a href={feed.webcalUrl} data-testid="feed-webcal">
              <CalendarPlus aria-hidden="true" />
              Open in calendar app
            </a>
          </Button>
        ) : null}
        <ActionButton
          action={() => newCalendarLinkAction({})}
          testId="feed-new"
          confirm={{ title: "Make a new link?", description: "The current link stops working at once and you add the new one to your calendar app.", confirmLabel: "New link" }}
        >
          New link
        </ActionButton>
        <ActionButton
          action={() => stopCalendarLinkAction({})}
          variant="ghost"
          testId="feed-stop"
          confirm={{ title: "Stop this link?", description: "Your calendar app stops getting office dates. You can make a new link later.", confirmLabel: "Stop link", destructive: true }}
        >
          Stop link
        </ActionButton>
      </div>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Works until</dt>
          <dd>
            <DateText value={feed.worksUntil ?? null} timeZone={timeZone} />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Last read by a calendar app</dt>
          <dd>{feed.lastReadAt ? <DateText value={feed.lastReadAt} mode="datetime" timeZone={timeZone} /> : "Not yet"}</dd>
        </div>
      </dl>
    </div>
  );
}

type FeedTypesFormProps = {
  /** The last save's result (kept by the panel, which outlives this form). */
  state: ActionState<{ url: string }>;
  formAction: (formData: FormData) => void;
  options: Option[];
  defaults: CalendarType[];
  submitLabel: string;
  hint?: string;
};

function FeedTypesForm({ state: latest, formAction, options, defaults, submitLabel, hint }: FeedTypesFormProps) {
  // A result from before this form was mounted belonged to the ticks it replaced: show only what this form sent.
  const [before] = useState(latest);
  const state = latest === before ? null : latest;
  const errors = fieldErrorsFor(state, "types");
  const errorId = "feed-types-error";
  return (
    <form action={formAction} className="space-y-3" data-testid="feed-types-form">
      <FormErrorAlert state={state} />
      <fieldset aria-describedby={errors?.length ? errorId : undefined} className="space-y-2">
        <legend className="text-sm font-medium">Kinds of dates in the link</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {options.map((o) => {
            const id = `feed-type-${o.value}`;
            return (
              <div key={o.value} className="flex items-center gap-2">
                <Checkbox id={id} name="types[]" value={o.value} defaultChecked={defaults.includes(o.value)} aria-invalid={errors?.length ? true : undefined} />
                <Label htmlFor={id} className="font-normal">
                  {o.label}
                </Label>
              </div>
            );
          })}
        </div>
        {errors?.length ? (
          <p id={errorId} className={cn("text-sm", TONE_STYLES.danger.text)}>
            {errors[0]}
          </p>
        ) : null}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Saving…" data-testid="feed-save">
          {submitLabel}
        </SubmitButton>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
    </form>
  );
}
