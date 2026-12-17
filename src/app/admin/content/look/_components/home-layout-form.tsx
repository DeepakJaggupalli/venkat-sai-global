"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useId, useState } from "react";

import { FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { HOME_BLOCK_KEYS } from "@/modules/site-look/layout";
import { saveHomeLayoutAction } from "@/modules/site-look/actions";

export type HomeLayoutRow = {
  key: string;
  label: string;
  shown: boolean;
  /** Hidden by Content > Homepage (link to the editor). */
  cmsHidden: boolean;
  /** Its switch is off in Modules (link with the switch key as the search). */
  switchedOff: string | null;
  needsContent: boolean;
};

/**
 * The homepage blocks in order: move each up or down with buttons (keyboard operable, no dragging) and switch each
 * on or off. Blocks hidden in Content > Homepage or switched off in Modules stay hidden whatever is set here; they
 * are marked with a link to where they are hidden. Read-only without content.publish.
 */
export function HomeLayoutForm({ initial, homepageHref, canChange }: { initial: HomeLayoutRow[]; homepageHref: string; canChange: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const router = useRouter();
  const [rows, setRows] = useState<HomeLayoutRow[]>(initial);
  const [announcement, setAnnouncement] = useState("");
  const [state, formAction] = useActionState(saveHomeLayoutAction, null);
  useActionToast(state, { onSuccess: () => router.refresh() });

  const move = (index: number, by: -1 | 1) => {
    const next = [...rows];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item!);
    setRows(next);
    setAnnouncement(`${item!.label}: position ${index + by + 1} of ${next.length}`);
    // At the top or bottom the pressed button is disabled, so keyboard focus moves to the other one of the row.
    const to = index + by;
    if (to === 0 || to === next.length - 1) requestAnimationFrame(() => document.getElementById(`${uid}-${item!.key}-${to === 0 ? "down" : "up"}`)?.focus());
  };
  const setShown = (key: string, shown: boolean) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, shown } : r)));
  const standard = () => setRows((prev) => HOME_BLOCK_KEYS.map((key) => prev.find((r) => r.key === key)).filter((r): r is HomeLayoutRow => Boolean(r)).map((r) => ({ ...r, shown: true })));
  const payload = { order: rows.map((r) => r.key), hidden: rows.filter((r) => !r.shown).map((r) => r.key) };

  return (
    <form action={formAction} className="space-y-4" data-testid="site-look-home-layout-form">
      <input type="hidden" name="layout:json" value={JSON.stringify(payload)} />
      <FormErrorAlert state={state} />
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <ol className="space-y-2" aria-label="Homepage sections in order">
        {rows.map((row, i) => {
          const switchId = `${uid}-${row.key}`;
          return (
            <li key={row.key} className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-white p-3" data-testid={`home-block-${row.key}`}>
              <span className="w-6 text-sm text-muted-foreground tabular-nums">{i + 1}.</span>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <Switch id={switchId} checked={row.shown} onCheckedChange={(on) => setShown(row.key, on)} disabled={!canChange} />
                <Label htmlFor={switchId} className="font-medium text-foreground">
                  {row.label}
                </Label>
                <StatusBadge tone={row.shown ? "success" : "neutral"} size="sm">
                  {row.shown ? "Shown" : "Not shown"}
                </StatusBadge>
                {row.cmsHidden ? (
                  <Link href={homepageHref} className="text-xs font-medium text-warning-strong underline underline-offset-4">
                    Hidden in Content &gt; Homepage
                  </Link>
                ) : null}
                {row.switchedOff ? (
                  <Link href={`/admin/settings/modules?q=${encodeURIComponent(row.switchedOff)}`} className="text-xs font-medium text-warning-strong underline underline-offset-4">
                    Switched off in Modules
                  </Link>
                ) : null}
                {row.needsContent ? <span className="text-xs text-muted-foreground">Shows only when there is something in it</span> : null}
              </div>
              {canChange ? (
                <span className="flex gap-1">
                  <Button id={`${switchId}-up`} type="button" variant="ghost" size="icon" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${row.label} up`}>
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button id={`${switchId}-down`} type="button" variant="ghost" size="icon" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Move ${row.label} down`}>
                    <ArrowDown aria-hidden="true" />
                  </Button>
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      {canChange ? (
        <div className="flex flex-wrap gap-2">
          <SubmitButton pendingLabel="Saving…">Save homepage order</SubmitButton>
          <Button type="button" variant="outline" onClick={standard}>
            Back to the standard order
          </Button>
        </div>
      ) : null}
    </form>
  );
}
