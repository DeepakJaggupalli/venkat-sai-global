"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";

import { FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { recordBatchTradeTestResultsAction } from "@/modules/training/batch-days-actions";

export type ResultsGridRow = {
  assessmentId: string;
  code: string;
  name: string;
  /** "scheduled" rows take a result here; recorded ones can only be published from here. */
  editable: boolean;
  /** Recorded and not yet published. */
  publishable: boolean;
  /** Published, and the trainee's course result still has to follow it (the viewer manages training). */
  applyCourseResult: boolean;
  recordedLabel: string | null;
  maxScore: number | null;
  note: string | null;
};

type Choice = "" | "pass" | "fail" | "retest";
const CHOICES: { value: Choice; label: string }[] = [
  { value: "", label: "Not yet" },
  { value: "pass", label: "Pass" },
  { value: "fail", label: "Not passed" },
  { value: "retest", label: "Retest" },
];

/**
 * Results of the batch's trade tests in one grid: a result, score and maximum per trainee, and one "publish" box.
 * Trainees see a result only once it is published. Corrections, evidence and retest dates are on each test's page.
 */
export function ResultsGrid({ batchId, rows }: { batchId: string; rows: ResultsGridRow[] }) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, { result: Choice; score: string; maxScore: string }>>(() =>
    Object.fromEntries(rows.map((r) => [r.assessmentId, { result: "" as Choice, score: "", maxScore: r.maxScore === null ? "" : String(r.maxScore) }])),
  );
  const [state, formAction] = useActionState(recordBatchTradeTestResultsAction, null);
  useActionToast(state, { onSuccess: () => router.refresh() });

  const update = (id: string, patch: Partial<{ result: Choice; score: string; maxScore: string }>) => setValues((v) => ({ ...v, [id]: { ...v[id]!, ...patch } }));
  const payload = rows.flatMap((r): { assessmentId: string; result: Choice; score?: string; maxScore?: string }[] => {
    const v = values[r.assessmentId]!;
    if (r.editable && v.result) return [{ assessmentId: r.assessmentId, result: v.result, score: v.score || undefined, maxScore: v.maxScore || undefined }];
    if (r.publishable || r.applyCourseResult) return [{ assessmentId: r.assessmentId, result: "" as const }];
    return [];
  });

  return (
    <form action={formAction} noValidate className="space-y-4" data-testid="trade-test-results">
      <input type="hidden" name="batchId" value={batchId} />
      <input type="hidden" name="results:json" value={JSON.stringify(payload)} />
      <FormErrorAlert state={state} fieldLabels={{ results: "Results" }} />
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <caption className="sr-only">Trade test results of this batch</caption>
          <thead className="bg-surface-subtle text-left">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">Trainee</th>
              <th scope="col" className="px-3 py-2 font-medium">Result</th>
              <th scope="col" className="px-3 py-2 font-medium">Score</th>
              <th scope="col" className="px-3 py-2 font-medium">Out of</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => {
              const v = values[r.assessmentId]!;
              const base = `res-${r.assessmentId}`;
              return (
                <tr key={r.assessmentId} data-testid="result-row">
                  <th scope="row" className="px-3 py-2 text-left font-medium">
                    <span id={`${base}-name`}>{r.name}</span>
                    <span className="block font-mono text-xs font-normal text-muted-foreground">{r.code}</span>
                    {r.note ? <span className="block text-xs font-normal text-muted-foreground">{r.note}</span> : null}
                  </th>
                  <td className="px-3 py-2">
                    {r.editable ? (
                      <>
                        <Label htmlFor={`${base}-result`} className="sr-only">
                          Result for {r.name}
                        </Label>
                        <select
                          id={`${base}-result`}
                          value={v.result}
                          onChange={(e) => update(r.assessmentId, { result: e.target.value as Choice })}
                          className="h-11 w-40 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        >
                          {CHOICES.map((c) => (
                            <option key={c.value} value={c.value}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </>
                    ) : (
                      <span>{r.recordedLabel ?? "—"}</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {r.editable ? (
                      <>
                        <Label htmlFor={`${base}-score`} className="sr-only">
                          Score for {r.name}
                        </Label>
                        <Input id={`${base}-score`} type="number" inputMode="decimal" min={0} step="0.01" className="w-24" value={v.score} onChange={(e) => update(r.assessmentId, { score: e.target.value })} disabled={!v.result} />
                      </>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    {r.editable ? (
                      <>
                        <Label htmlFor={`${base}-max`} className="sr-only">
                          Maximum score for {r.name}
                        </Label>
                        <Input id={`${base}-max`} type="number" inputMode="decimal" min={0.01} step="0.01" className="w-24" value={v.maxScore} onChange={(e) => update(r.assessmentId, { maxScore: e.target.value })} disabled={!v.result} />
                      </>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Checkbox id="results-publish" name="publish" value="true" />
          <div className="grid gap-1">
            <Label htmlFor="results-publish" className="font-normal">
              Publish results to trainees
            </Label>
            <p className="text-xs text-muted-foreground">Trainees are told and see Passed, Not passed or Retest. A published pass makes the trade test certificate for approval.</p>
          </div>
        </div>
        <SubmitButton pendingLabel="Saving…" disabled={!payload.length}>
          Save results
        </SubmitButton>
      </div>
    </form>
  );
}
