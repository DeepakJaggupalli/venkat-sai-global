"use client";

import { ArrowUp, Plus, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CustomFieldOption } from "@/db/schema/form-custom-fields";
import { CUSTOM_OPTION_LABEL_MAX, CUSTOM_OPTIONS_MAX } from "@/modules/form-fields/schemas";

type Row = CustomFieldOption & { uid: number };

/**
 * The options of a choice question, posted as `options:json`. Existing options keep their stored value (answers use
 * it), so renaming one keeps earlier answers; new options get a value from the English wording when saved.
 */
export function OptionsEditor({ initial, translated }: { initial: readonly CustomFieldOption[]; translated: boolean }) {
  const id = useId();
  const counter = useRef(initial.length);
  const [rows, setRows] = useState<Row[]>(() => (initial.length ? initial.map((o, uid) => ({ ...o, uid })) : [{ value: "", label: "", uid: 0 }]));

  const update = (uid: number, patch: Partial<CustomFieldOption>) => setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, ...patch } : r)));
  const remove = (uid: number) => setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.uid !== uid) : prev));
  const moveUp = (index: number) =>
    setRows((prev) => {
      const next = [...prev];
      [next[index - 1], next[index]] = [next[index]!, next[index - 1]!];
      return next;
    });
  const add = () => setRows((prev) => (prev.length >= CUSTOM_OPTIONS_MAX ? prev : [...prev, { value: "", label: "", uid: ++counter.current }]));
  const payload = rows.map(({ value, label, labelHi, labelTe }) => ({ value: value || undefined, label, labelHi, labelTe }));

  return (
    <fieldset className="space-y-3" data-field-name="options">
      <legend className="text-sm font-medium text-foreground">
        Options <span className="font-normal text-muted-foreground">({rows.length} of {CUSTOM_OPTIONS_MAX})</span>
      </legend>
      <input type="hidden" name="options:json" value={JSON.stringify(payload)} />
      <ol className="space-y-2">
        {rows.map((row, index) => (
          <li key={row.uid} className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-white p-3">
            <div className="grid min-w-48 flex-1 gap-1">
              <Label htmlFor={`${id}-${row.uid}-en`} className="text-xs">
                Option {index + 1} (English)
              </Label>
              <Input id={`${id}-${row.uid}-en`} value={row.label} maxLength={CUSTOM_OPTION_LABEL_MAX} onChange={(e) => update(row.uid, { label: e.target.value })} />
            </div>
            {translated ? (
              <>
                <div className="grid min-w-40 flex-1 gap-1">
                  <Label htmlFor={`${id}-${row.uid}-hi`} className="text-xs">
                    Hindi <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Input id={`${id}-${row.uid}-hi`} lang="hi" value={row.labelHi ?? ""} maxLength={CUSTOM_OPTION_LABEL_MAX} onChange={(e) => update(row.uid, { labelHi: e.target.value })} />
                </div>
                <div className="grid min-w-40 flex-1 gap-1">
                  <Label htmlFor={`${id}-${row.uid}-te`} className="text-xs">
                    Telugu <span className="font-normal text-muted-foreground">(optional)</span>
                  </Label>
                  <Input id={`${id}-${row.uid}-te`} lang="te" value={row.labelTe ?? ""} maxLength={CUSTOM_OPTION_LABEL_MAX} onChange={(e) => update(row.uid, { labelTe: e.target.value })} />
                </div>
              </>
            ) : null}
            <div className="flex gap-1">
              <Button type="button" variant="ghost" size="sm" onClick={() => moveUp(index)} disabled={index === 0} aria-label={`Move option ${index + 1} up`}>
                <ArrowUp aria-hidden="true" />
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => remove(row.uid)} disabled={rows.length === 1} aria-label={`Remove option ${index + 1}`}>
                <Trash2 aria-hidden="true" />
              </Button>
            </div>
          </li>
        ))}
      </ol>
      <Button type="button" variant="outline" size="sm" onClick={add} disabled={rows.length >= CUSTOM_OPTIONS_MAX}>
        <Plus aria-hidden="true" />
        Add an option
      </Button>
      <p className="text-xs text-muted-foreground">Earlier answers keep a removed option, shown by its saved code (for example two_wheeler).</p>
    </fieldset>
  );
}
