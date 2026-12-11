"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";

import { FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AttendanceStatus } from "@/db/schema/training";
import { cn } from "@/lib/utils";
import { recordDayAttendanceAction } from "@/modules/training/batch-days-actions";
import { ATTENDANCE_STATUS_ADMIN_LABELS, DAY_REGISTER_STATUSES } from "@/modules/training/batch-days-rules";

/**
 * The same large targets and status colours as the Institution Portal register; the text label is always shown.
 * Present uses the body text colour: success-strong on success-soft is 4.48:1, below WCAG AA for 14 px text.
 */
const STATUS_STYLE: Record<AttendanceStatus, string> = {
  present: "peer-checked:border-success peer-checked:bg-success-soft peer-checked:text-foreground",
  late: "peer-checked:border-warning peer-checked:bg-warning-soft peer-checked:text-warning-strong",
  absent: "peer-checked:border-danger peer-checked:bg-danger-soft peer-checked:text-danger-strong",
  excused: "peer-checked:border-info peer-checked:bg-info-soft peer-checked:text-info",
};

export type DayRegisterLearner = { enrolmentId: string; name: string };

/**
 * One screen for one day: a row per trainee with Present / Late / Absent / On leave (a radio group, so arrow keys
 * move between the choices), "Mark the rest present", live counts and one Save, enabled once everyone is marked (the
 * server refuses a partial register too). Leaving with unsaved marks asks first. Read-only when the viewer cannot
 * save or the date is closed.
 */
export function DayRegister({
  batchId,
  date,
  dateLabel,
  learners,
  marks: saved,
  topic,
  canSave,
}: {
  batchId: string;
  date: string;
  dateLabel: string;
  learners: DayRegisterLearner[];
  marks: Record<string, AttendanceStatus>;
  topic: string | null;
  canSave: boolean;
}) {
  const router = useRouter();
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>(saved);
  const [dirty, setDirty] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [state, formAction] = useActionState(recordDayAttendanceAction, null);

  useActionToast(state, {
    onSuccess: (result) => {
      setDirty(false);
      setAnnouncement(result.message ?? "Attendance saved.");
      router.refresh();
    },
    onError: (result) => setAnnouncement(result.error),
  });

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (update: (m: Record<string, AttendanceStatus>) => Record<string, AttendanceStatus>) => {
    setMarks(update);
    setDirty(true);
  };
  const counts = DAY_REGISTER_STATUSES.map((s) => ({ s, n: learners.filter((l) => marks[l.enrolmentId] === s).length }));
  const unmarked = learners.filter((l) => !marks[l.enrolmentId]).length;
  const records = learners.flatMap((l) => (marks[l.enrolmentId] ? [{ enrolmentId: l.enrolmentId, status: marks[l.enrolmentId] }] : []));

  return (
    <form action={formAction} noValidate className="space-y-4" data-testid="day-register">
      <input type="hidden" name="batchId" value={batchId} />
      <input type="hidden" name="sessionDate" value={date} />
      <input type="hidden" name="records:json" value={JSON.stringify(records)} />
      <FormErrorAlert state={state} fieldLabels={{ sessionDate: "Class date", records: "Trainees", topic: "Topic" }} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground" data-testid="register-counts">
          {counts
            .filter((c) => c.n)
            .map((c) => `${c.n} ${ATTENDANCE_STATUS_ADMIN_LABELS[c.s].toLowerCase()}`)
            .join(" · ") || "Nobody marked yet"}
          {unmarked ? ` · ${unmarked} not marked` : ""}
        </p>
        {canSave ? (
          <Button type="button" variant="outline" size="sm" onClick={() => set((m) => Object.fromEntries(learners.map((l) => [l.enrolmentId, m[l.enrolmentId] ?? "present"])))} disabled={!unmarked}>
            <Check aria-hidden="true" /> Mark the rest present
          </Button>
        ) : null}
      </div>

      <ul className="divide-y divide-border rounded-lg border border-border" aria-label={`Attendance on ${dateLabel}`}>
        {learners.map((l) => (
          <li key={l.enrolmentId} className="space-y-2 p-3 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:space-y-0" data-testid="register-row">
            <p className="font-medium text-foreground" id={`reg-${l.enrolmentId}`}>
              {l.name}
            </p>
            <div role="radiogroup" aria-labelledby={`reg-${l.enrolmentId}`} className="grid grid-cols-4 gap-1.5">
              {DAY_REGISTER_STATUSES.map((s) => (
                <label key={s} className="relative">
                  <input
                    type="radio"
                    name={`reg-${l.enrolmentId}`}
                    value={s}
                    checked={marks[l.enrolmentId] === s}
                    disabled={!canSave}
                    onChange={() => set((m) => ({ ...m, [l.enrolmentId]: s }))}
                    className="peer sr-only"
                  />
                  <span
                    className={cn(
                      "flex min-h-11 items-center justify-center rounded-md border border-border px-2 text-sm font-medium text-muted-foreground transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring sm:min-w-24",
                      canSave ? "cursor-pointer" : "cursor-default opacity-90",
                      STATUS_STYLE[s],
                    )}
                  >
                    {ATTENDANCE_STATUS_ADMIN_LABELS[s]}
                  </span>
                </label>
              ))}
            </div>
          </li>
        ))}
      </ul>

      {canSave ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid gap-1.5 sm:w-96">
            <Label htmlFor="register-topic">Topic (optional)</Label>
            <Input id="register-topic" name="topic" maxLength={200} defaultValue={topic ?? ""} placeholder="e.g. Root pass practice" onChange={() => setDirty(true)} />
          </div>
          <div className="grid gap-1.5 sm:justify-items-end">
            <SubmitButton pendingLabel="Saving…" size="lg" disabled={!records.length || unmarked > 0} aria-describedby={unmarked ? "register-save-hint" : undefined}>
              Save attendance
            </SubmitButton>
            {unmarked ? (
              <p id="register-save-hint" className="text-xs text-muted-foreground">
                Mark every trainee to save, or use Mark the rest present.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </form>
  );
}
