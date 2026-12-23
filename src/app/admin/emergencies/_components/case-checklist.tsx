"use client";

import { ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useTransition } from "react";
import { toast } from "sonner";

import { Checkbox } from "@/components/ui/checkbox";
import { toggleEmergencyCaseStepAction } from "@/modules/worker-welfare/actions";

export type CaseChecklistLink = { label: string; href: string; external: boolean };
export type CaseChecklistStep = { key: string; label: string; done: boolean; doneText: string | null; links: CaseChecklistLink[] };

const LINK = "inline-flex items-center gap-1 font-medium text-teal-strong underline underline-offset-4";

/**
 * The checklist of a case as labelled checkboxes: ticking saves at once (with the time and who did it) and adds a line
 * to the timeline. Read only when the case is closed. Links are the official contacts resolved on the server.
 */
export function CaseChecklist({ caseId, steps, readOnly }: { caseId: string; steps: CaseChecklistStep[]; readOnly: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const baseId = useId();

  const toggle = (step: string, done: boolean) =>
    start(async () => {
      const result = await toggleEmergencyCaseStepAction({ id: caseId, step, done });
      if (result.ok) {
        toast.success(result.message ?? "Saved.");
        router.refresh();
      } else toast.error(result.error);
    });

  return (
    <ul className="space-y-3" aria-busy={pending || undefined} data-testid="emergency-checklist">
      {steps.map((s) => {
        const id = `${baseId}-${s.key}`;
        return (
          <li key={s.key} className="flex items-start gap-3 rounded-lg border border-border p-3">
            <Checkbox id={id} checked={s.done} disabled={readOnly || pending} onCheckedChange={(v) => toggle(s.key, v === true)} className="mt-0.5" aria-describedby={s.doneText ? `${id}-done` : undefined} />
            <div className="min-w-0 space-y-1 text-sm">
              <label htmlFor={id} className="font-medium text-foreground">
                {s.label}
              </label>
              {s.doneText ? (
                <p id={`${id}-done`} className="text-xs text-success-strong">
                  {s.doneText}
                </p>
              ) : null}
              {s.links.length ? (
                <ul className="flex flex-wrap gap-x-4 gap-y-1">
                  {s.links.map((l) => (
                    <li key={l.href}>
                      {l.external ? (
                        <a href={l.href} target="_blank" rel="noopener noreferrer" className={LINK}>
                          {l.label}
                          <ExternalLink aria-hidden="true" className="size-3" />
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      ) : (
                        <a href={l.href} className={LINK}>
                          {l.label}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
