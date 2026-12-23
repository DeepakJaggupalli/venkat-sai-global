"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/lib/actions";
import { saveOnlineTimesAction } from "@/modules/online-interviews/actions";
import { formatInZone, toMinutes } from "@/modules/online-interviews/rules";
import { TIME_FIELD_PREFIX } from "@/modules/online-interviews/schemas";

export type TimesFormRow = { bookingId: string; name: string; time: string; employerTime: string | null };

/** One row: the India time input and the employer's clock for it (from the server until the time is changed). */
function TimeRow({ row, index, date, zone, state }: { row: TimesFormRow; index: number; date: string; zone: string; state: ActionState<undefined> }) {
  const [value, setValue] = useState(row.time);
  const typed = value.slice(0, 5);
  const employerTime = typed === row.time ? row.employerTime : toMinutes(typed) !== null ? formatInZone(date, typed, zone) : null;
  return (
    <tr className="border-t border-border align-top">
      <td className="px-3 py-2 text-sm tabular-nums text-muted-foreground">{index + 1}</td>
      <th scope="row" className="px-3 py-2 text-left text-sm font-medium text-foreground">
        {row.name}
      </th>
      <td className="px-3 py-2">
        <FormField label={`Time in India for ${row.name}`} name={`${TIME_FIELD_PREFIX}${row.bookingId}`} state={state} hideLabel>
          <Input type="time" step={60} value={value} onChange={(e) => setValue(e.target.value)} className="w-36" />
        </FormField>
      </td>
      <td className="px-3 py-2 text-sm text-foreground">{employerTime ?? <span className="text-muted-foreground">-</span>}</td>
    </tr>
  );
}

/**
 * Times of the day's people: one time input (India time) per person, with the employer's clock next to it. Blank
 * clears a time. Inputs are controlled, so typed times stay after a failed save; errors come back per person (outside
 * the day, or a recorded call).
 */
export function OnlineTimesForm({ slotId, rows, date, zone, zoneLabel, windowText }: { slotId: string; rows: TimesFormRow[]; date: string; zone: string; zoneLabel: string; windowText: string }) {
  const router = useRouter();
  const [state, formAction] = useActionState(saveOnlineTimesAction, null);
  useActionToast(state, { onSuccess: () => router.refresh() });

  return (
    <form action={formAction} noValidate className="space-y-3" data-testid="online-times-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="slotId" value={slotId} />
      <p className="text-sm text-muted-foreground">{windowText}. Leave a time blank to remove it.</p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[32rem] text-left">
          <caption className="sr-only">Interview time for each person</caption>
          <thead className="bg-surface-subtle text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">
                S.No
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                Name
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                India time
              </th>
              <th scope="col" className="px-3 py-2 font-medium">
                {zoneLabel}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <TimeRow key={row.bookingId} row={row} index={i} date={date} zone={zone} state={state} />
            ))}
          </tbody>
        </table>
      </div>
      <SubmitButton pendingLabel="Saving…">Save times</SubmitButton>
    </form>
  );
}
