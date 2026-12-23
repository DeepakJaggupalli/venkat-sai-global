"use client";

import { Plus, Trash2 } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/actions";
import { formatMoney, toMinorUnits } from "@/lib/format";
import { QUOTE_LIMITS, QUOTE_LINE_KIND_LABELS, QUOTE_LINE_KINDS, QUOTE_MAX_LINES } from "@/modules/quotes/rules";

export type QuoteLineDraft = {
  key: string;
  kind: (typeof QUOTE_LINE_KINDS)[number];
  label: string;
  workers: string;
  unitAmount: string;
  requirementLineId: string | null;
};

function newLineKey(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** Line errors from the action ("lines.0.unitAmount" → line 1, field unitAmount). */
function lineErrors(state: ActionState<unknown>): { index: number | null; field: string | null; message: string }[] {
  if (!state || state.ok || !state.fieldErrors) return [];
  return Object.entries(state.fieldErrors)
    .filter(([key]) => key === "lines" || key.startsWith("lines."))
    .flatMap(([key, messages]) => {
      const [, index, field] = key.split(".");
      return messages.map((message) => ({ index: index !== undefined ? Number(index) : null, field: field ?? null, message }));
    });
}

const inputClass = "h-10 w-full rounded-md border border-input bg-white px-2 text-sm aria-invalid:border-danger";

/**
 * The quote's lines: a fee per worker for a trade (workers x fee) or a fixed amount, in the quote's currency. Posts the
 * list as `lines:json`; the total shown is a preview, the server works it out again.
 */
export function QuoteLinesEditor({ lines, onChange, currency, state }: { lines: QuoteLineDraft[]; onChange: (next: QuoteLineDraft[]) => void; currency: string | null; state: ActionState<unknown> }) {
  const id = useId();
  const errors = lineErrors(state);
  const has = (index: number, field: string) => errors.some((e) => e.index === index && e.field === field);
  const update = (key: string, patch: Partial<QuoteLineDraft>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const amountOf = (l: QuoteLineDraft): number | null => {
    const unit = Number(l.unitAmount);
    if (!currency || l.unitAmount.trim() === "" || !Number.isFinite(unit)) return null;
    const workers = l.kind === "per_worker" ? Number(l.workers) || 0 : 1;
    return toMinorUnits(unit, currency) * workers;
  };
  const total = lines.reduce((sum, l) => sum + (amountOf(l) ?? 0), 0);
  const payload = lines.map((l) => ({ kind: l.kind, label: l.label, workers: l.kind === "per_worker" ? l.workers : "", unitAmount: l.unitAmount, requirementLineId: l.requirementLineId ?? "" }));

  return (
    <fieldset className="space-y-3" data-testid="quote-lines">
      <legend className="text-sm font-medium text-foreground">Fees{currency ? ` (in ${currency})` : ""}</legend>
      <input type="hidden" name="lines:json" value={JSON.stringify(payload)} />
      <ol className="space-y-3">
        {lines.map((l, i) => {
          const amount = amountOf(l);
          return (
            <li key={l.key} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
              <div className="space-y-1">
                <label htmlFor={`${id}-${l.key}-label`} className="text-xs text-muted-foreground">
                  Line {i + 1}: what it is for
                </label>
                <input id={`${id}-${l.key}-label`} value={l.label} maxLength={QUOTE_LIMITS.lineLabel} onChange={(e) => update(l.key, { label: e.target.value })} className={inputClass} aria-invalid={has(i, "label") || undefined} />
              </div>
              <div className="space-y-1">
                <label htmlFor={`${id}-${l.key}-kind`} className="text-xs text-muted-foreground">
                  Charged as
                </label>
                <select id={`${id}-${l.key}-kind`} value={l.kind} onChange={(e) => update(l.key, { kind: e.target.value as QuoteLineDraft["kind"] })} className={inputClass}>
                  {QUOTE_LINE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {QUOTE_LINE_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor={`${id}-${l.key}-workers`} className="text-xs text-muted-foreground">
                  Workers
                </label>
                <input
                  id={`${id}-${l.key}-workers`}
                  type="number"
                  min={1}
                  max={10_000}
                  inputMode="numeric"
                  value={l.kind === "per_worker" ? l.workers : ""}
                  disabled={l.kind !== "per_worker"}
                  onChange={(e) => update(l.key, { workers: e.target.value })}
                  className={inputClass}
                  aria-invalid={has(i, "workers") || undefined}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor={`${id}-${l.key}-unit`} className="text-xs text-muted-foreground">
                  {l.kind === "per_worker" ? "Fee per worker" : "Amount"}
                </label>
                <input id={`${id}-${l.key}-unit`} type="number" min={0} step="0.001" inputMode="decimal" value={l.unitAmount} onChange={(e) => update(l.key, { unitAmount: e.target.value })} className={inputClass} aria-invalid={has(i, "unitAmount") || undefined} />
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  {amount !== null && currency ? `Line total ${formatMoney(amount, currency)}` : null}
                </p>
              </div>
              <Button type="button" variant="ghost" size="icon" onClick={() => onChange(lines.filter((x) => x.key !== l.key))} disabled={lines.length === 1} aria-label={`Remove line ${i + 1}`}>
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          );
        })}
      </ol>
      {errors.length ? (
        <ul className="list-disc space-y-1 pl-5 text-sm font-medium text-danger-strong" data-testid="quote-line-errors">
          {errors.map((e) => (
            <li key={`${e.index}-${e.field}-${e.message}`}>{e.index !== null ? `Line ${e.index + 1}: ${e.message}` : e.message}</li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {lines.length < QUOTE_MAX_LINES ? (
          <Button type="button" variant="outline" size="sm" onClick={() => onChange([...lines, { key: newLineKey(), kind: "fixed", label: "", workers: "", unitAmount: "", requirementLineId: null }])}>
            <Plus aria-hidden="true" />
            Add a line
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">Up to {QUOTE_MAX_LINES} lines.</span>
        )}
        <p className="text-sm font-semibold text-foreground" aria-live="polite">
          Total: {currency ? formatMoney(total, currency) : "choose the currency"}
        </p>
      </div>
    </fieldset>
  );
}
