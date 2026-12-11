"use client";

import { Plus, X } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DocumentRequestItemKind } from "@/db/schema/document-requests";
import { ITEM_PRESETS, MAX_ITEMS_PER_REQUEST, needsTitle, TITLE_MAX, TITLED_KINDS } from "@/modules/document-requests/rules";
import { CV_DOCUMENT_ALL_KIND_VALUES, CV_DOCUMENT_KIND_LABELS } from "@/modules/operations/cv-submission-schemas";

type Extra = { key: number; kind: DocumentRequestItemKind; title: string };

const SELECT =
  "h-9 rounded-md border border-input bg-white px-2 text-sm text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/**
 * The documents to ask for: quick picks (a passport copy is the first and last page), a title for kinds that can be
 * asked more than once ("ITI welder certificate"), and further titled documents. Posts `items:json`; the server
 * validates everything again. `initial` pre-ticks presets (for example the visa-file documents still missing).
 */
export function DocumentItemPicker({ error, initial = [] }: { error?: string; initial?: readonly string[] }) {
  const id = useId();
  const [picked, setPicked] = useState<Set<string>>(() => new Set(initial));
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [extras, setExtras] = useState<Extra[]>([]);

  const items = [
    ...ITEM_PRESETS.filter((p) => picked.has(p.key)).flatMap((p) => p.items.map((i) => ({ kind: i.kind, title: TITLED_KINDS.includes(i.kind) ? titles[p.key]?.trim() || undefined : undefined }))),
    ...extras.map((e) => ({ kind: e.kind, title: e.title.trim() || undefined })),
  ];

  return (
    <fieldset className="space-y-3" data-field-name="items" aria-describedby={error ? `${id}-error` : `${id}-hint`}>
      <legend className="text-sm font-medium">Documents to ask for</legend>
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        Up to {MAX_ITEMS_PER_REQUEST} at a time. The person uploads one file for each. A title is shown as you type it, in every language.
      </p>
      <input type="hidden" name="items:json" value={JSON.stringify(items)} />
      <ul className="grid gap-2 sm:grid-cols-2">
        {ITEM_PRESETS.map((preset) => {
          const on = picked.has(preset.key);
          const titled = preset.items.some((i) => TITLED_KINDS.includes(i.kind));
          const required = preset.items.some((i) => needsTitle(i.kind));
          return (
            <li key={preset.key} className="space-y-2 rounded-lg border border-border p-3">
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`${id}-${preset.key}`}
                  checked={on}
                  onCheckedChange={(v) => {
                    const next = new Set(picked);
                    if (v === true) next.add(preset.key);
                    else next.delete(preset.key);
                    setPicked(next);
                  }}
                  data-testid={`drq-preset-${preset.key}`}
                />
                <Label htmlFor={`${id}-${preset.key}`} className="font-normal">
                  {preset.label}
                </Label>
              </div>
              {on && titled ? (
                <div className="space-y-1">
                  <Label htmlFor={`${id}-${preset.key}-title`} className="text-xs text-muted-foreground">
                    {required ? "Which document (required)" : "Which one (optional)"}
                  </Label>
                  <Input
                    id={`${id}-${preset.key}-title`}
                    value={titles[preset.key] ?? ""}
                    maxLength={TITLE_MAX}
                    required={required}
                    onChange={(e) => setTitles({ ...titles, [preset.key]: e.target.value })}
                    placeholder={preset.key === "certificate" ? "ITI welder certificate" : preset.key === "other" ? "Trade test card" : ""}
                    data-testid={`drq-title-${preset.key}`}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {extras.length ? (
        <ul className="space-y-2" aria-label="More documents">
          {extras.map((extra, index) => (
            <li key={extra.key} className="flex flex-wrap items-end gap-2">
              <div className="space-y-1">
                <Label htmlFor={`${id}-extra-${extra.key}-kind`} className="text-xs text-muted-foreground">
                  Document {index + 1}
                </Label>
                <select
                  id={`${id}-extra-${extra.key}-kind`}
                  className={SELECT}
                  value={extra.kind}
                  onChange={(e) => setExtras(extras.map((x) => (x.key === extra.key ? { ...x, kind: e.target.value as DocumentRequestItemKind } : x)))}
                >
                  {CV_DOCUMENT_ALL_KIND_VALUES.map((k) => (
                    <option key={k} value={k}>
                      {CV_DOCUMENT_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor={`${id}-extra-${extra.key}-title`} className="text-xs text-muted-foreground">
                  Title{needsTitle(extra.kind) ? " (required)" : ""}
                </Label>
                <Input
                  id={`${id}-extra-${extra.key}-title`}
                  value={extra.title}
                  maxLength={TITLE_MAX}
                  onChange={(e) => setExtras(extras.map((x) => (x.key === extra.key ? { ...x, title: e.target.value } : x)))}
                />
              </div>
              <Button type="button" variant="ghost" size="icon" onClick={() => setExtras(extras.filter((x) => x.key !== extra.key))} aria-label={`Remove document ${index + 1}`}>
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <Button type="button" variant="outline" size="sm" onClick={() => setExtras([...extras, { key: Date.now(), kind: "certificate", title: "" }])} disabled={items.length >= MAX_ITEMS_PER_REQUEST}>
        <Plus aria-hidden="true" />
        Add another document
      </Button>
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
