"use client";

import { useActionState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "@/lib/actions";
import { saveQueueDayAction, updateQueueDayAction } from "@/modules/walkin-queue/actions";
import { COUNTER_MAX, MAX_COUNTERS, QUEUE_TITLE_MAX, QUEUE_VENUE_MAX } from "@/modules/walkin-queue/rules";

const INPUT = "h-12 text-base";

const COUNTERS_HINT = `One per line, up to ${MAX_COUNTERS}, each up to ${COUNTER_MAX} characters. For example Desk 1, Room A, Test bay 2.`;
const TITLE_HINT = "Shown on the waiting-room screen. Never put an employer's name here.";

type NewProps = { mode: "new"; defaults: { date: string; venue: string; title: string }; minDate: string; maxDate: string };
type EditProps = { mode: "edit"; id: string; defaults: { title: string; counters: string[] } };

function TitleAndCounters({ state, title, counters }: { state: ActionState; title: string; counters: string }) {
  return (
    <>
      <FormField label="Heading on the screen" name="title" optional state={state} hint={TITLE_HINT}>
        <Input defaultValue={title} maxLength={QUEUE_TITLE_MAX} placeholder="Interview and trade test day" className={INPUT} />
      </FormField>
      <FormField label="Counters and rooms" name="counters" required state={state} hint={COUNTERS_HINT}>
        <Textarea defaultValue={counters} rows={4} className="text-base" data-testid="queue-counters" />
      </FormField>
    </>
  );
}

/** Start a queue (date, place, heading, counters) or change the heading and counters of an open one. */
export function DayForm(props: NewProps | EditProps) {
  const [state, formAction] = useActionState(props.mode === "new" ? saveQueueDayAction : updateQueueDayAction, null);
  useActionToast(state);
  if (props.mode === "edit") {
    return (
      <form action={formAction} onResetCapture={keepFormValues} noValidate className="space-y-4" data-testid="queue-edit-form">
        <FormErrorAlert state={state} />
        <input type="hidden" name="id" value={props.id} />
        <TitleAndCounters state={state} title={props.defaults.title} counters={props.defaults.counters.join("\n")} />
        <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
      </form>
    );
  }
  return (
    <form action={formAction} onResetCapture={keepFormValues} noValidate className="space-y-4" data-testid="queue-new-form">
      <FormErrorAlert state={state} />
      <div className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
        <FormField label="Date" name="date" required state={state}>
          <Input type="date" defaultValue={props.defaults.date} min={props.minDate} max={props.maxDate} className={INPUT} />
        </FormField>
        <FormField label="Place" name="venue" required state={state} hint="One queue per date and place.">
          <Input defaultValue={props.defaults.venue} maxLength={QUEUE_VENUE_MAX} placeholder="Main office" className={INPUT} />
        </FormField>
      </div>
      <TitleAndCounters state={state} title={props.defaults.title} counters={"Desk 1"} />
      <SubmitButton pendingLabel="Starting…" className="min-h-12">
        Start the queue
      </SubmitButton>
    </form>
  );
}
