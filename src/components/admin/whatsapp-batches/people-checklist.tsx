"use client";

import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { WhatsappExclusionReason } from "@/db/schema/whatsapp-messages";
import type { NewBatchPerson } from "@/modules/whatsapp-batches/queries";
import { EXCLUSION_LABELS, PERSON_KIND_LABELS } from "@/modules/whatsapp-batches/rules";

/**
 * Who gets the batch: every person of the source with a tick box, in source order. People the template cannot go to
 * (no number, opted out, a repeated number, sent recently, under 18 for job alerts) are shown greyed out with the
 * reason and cannot be ticked. Numbers are masked.
 */
export function PeopleChecklist({
  people,
  exclusions,
  ticked,
  max,
  error,
  onToggle,
  onSelectAll,
  onSelectNone,
}: {
  people: NewBatchPerson[];
  exclusions: ReadonlyMap<string, WhatsappExclusionReason>;
  ticked: ReadonlySet<string>;
  max: number;
  error?: string;
  onToggle: (key: string, on: boolean) => void;
  onSelectAll: () => void;
  onSelectNone: () => void;
}) {
  const eligible = people.length - exclusions.size;
  const count = people.filter((p) => ticked.has(p.key) && !exclusions.has(p.key)).length;
  return (
    <fieldset className="space-y-3" data-field-name="people" aria-describedby={error ? "people-error" : undefined}>
      <legend className="text-sm font-medium">People</legend>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" className="min-h-11 md:min-h-7" onClick={onSelectAll} disabled={!eligible}>
          {eligible > max ? `Select the first ${max}` : "Select all"}
        </Button>
        <Button type="button" variant="outline" size="sm" className="min-h-11 md:min-h-7" onClick={onSelectNone} disabled={!count}>
          Select none
        </Button>
        <p className="text-sm text-muted-foreground" aria-live="polite" data-testid="whatsapp-people-count">
          {count} of {max} ticked{count > max ? `: a batch holds at most ${max} people, untick some` : ""}
        </p>
      </div>
      {error ? (
        <p id="people-error" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card" data-testid="whatsapp-people">
        {people.map((p, index) => {
          const excluded = exclusions.get(p.key);
          const id = `person-${index}`;
          return (
            <li key={p.key} className="flex items-center gap-3 px-3 py-2" data-excluded={excluded ? "true" : undefined}>
              <Checkbox id={id} checked={!excluded && ticked.has(p.key)} disabled={Boolean(excluded)} onCheckedChange={(v) => onToggle(p.key, v === true)} />
              <Label htmlFor={id} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 font-normal">
                <span className={excluded ? "text-muted-foreground" : "font-medium"}>{p.name}</span>
                <StatusBadge size="sm" tone="neutral" dot={false}>
                  {PERSON_KIND_LABELS[p.kind]}
                </StatusBadge>
                {p.trade ? <span className="text-sm text-muted-foreground">{p.trade}</span> : null}
                {p.ref ? <span className="font-mono text-xs text-muted-foreground">{p.ref}</span> : null}
                <span className="font-mono text-xs text-muted-foreground">{p.phoneMasked || "No number"}</span>
                {excluded ? (
                  <StatusBadge size="sm" tone="warning">
                    {EXCLUSION_LABELS[excluded]}
                  </StatusBadge>
                ) : null}
              </Label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
