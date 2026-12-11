"use client";

import { AlarmClock, ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";
import { snoozeStaffTaskAction, snoozeStaffTaskFormAction } from "@/modules/operations/admin-actions";
import { snoozeOptions, type SnoozeKey, type SnoozeOption } from "@/modules/operations/task-rules";

/** What the menu needs to show the preset times: the viewer's zone and the morning hour (Settings). */
export type SnoozeSettings = { zone: string; morningHour: number };

/**
 * "Snooze" menu of one open task: the presets (in 1 hour, tomorrow morning, next Monday morning) and "Pick a time…"
 * (a small dialog). A preset sends only its key: the server works out the time when the click arrives, so a page left
 * open for hours still snoozes for what the menu says. The times shown are worked out each time the menu opens.
 */
export function SnoozeMenu({ taskId, taskTitle, zone, morningHour }: { taskId: string; taskTitle: string } & SnoozeSettings) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [picking, setPicking] = useState(false);
  const [options, setOptions] = useState<SnoozeOption[]>([]);

  const snooze = (preset: SnoozeKey) => {
    if (pending) return;
    start(async () => {
      const result = await snoozeStaffTaskAction({ id: taskId, preset });
      if (result.ok) {
        toast.success(result.message ?? "Task snoozed");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  };

  const refreshOptions = (open: boolean) => {
    if (open) setOptions(snoozeOptions(new Date(), zone, morningHour));
  };

  return (
    <>
      <DropdownMenu onOpenChange={refreshOptions}>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="sm" aria-disabled={pending || undefined} aria-label={`Snooze: ${taskTitle}`} data-testid="task-snooze">
            <AlarmClock aria-hidden="true" />
            {pending ? "Working…" : "Snooze"}
            <ChevronDown aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {options.map((o) => (
            <DropdownMenuItem key={o.key} onSelect={() => snooze(o.key)}>
              <span className="flex flex-col">
                <span>{o.label}</span>
                <span className="text-xs text-muted-foreground">{formatDateTime(o.until, { timeZone: zone })}</span>
              </span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setPicking(true)}>Pick a time…</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ResponsiveDialog open={picking} onOpenChange={setPicking} title="Snooze until" description={taskTitle} size="sm">
        {picking ? <PickTimeForm taskId={taskId} onDone={() => setPicking(false)} /> : null}
      </ResponsiveDialog>
    </>
  );
}

/** datetime-local has no zone: the visible input is unnamed and a hidden input sends the instant (ISO 8601). */
function PickTimeForm({ taskId, onDone }: { taskId: string; onDone: () => void }) {
  const router = useRouter();
  const [state, formAction] = useActionState(snoozeStaffTaskFormAction, null);
  const [local, setLocal] = useState("");
  const parsed = local ? new Date(local) : null;
  const iso = parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : "";
  useActionToast(state, {
    onSuccess: () => {
      onDone();
      router.refresh();
    },
  });
  return (
    <form action={formAction} noValidate className="space-y-4" data-testid="task-snooze-form">
      <FormErrorAlert state={state} />
      <input type="hidden" name="id" value={taskId} />
      <FormField label="New due time" name="until" required state={state} hint="In the future, at most 90 days ahead.">
        {({ name, ...field }) => (
          <>
            <Input {...field} type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} />
            <input type="hidden" name={name} value={iso} />
          </>
        )}
      </FormField>
      <SubmitButton pendingLabel="Snoozing…">Snooze</SubmitButton>
    </form>
  );
}
