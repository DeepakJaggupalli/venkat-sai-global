"use client";

import { Accessibility, BookOpenText, Check, ChevronDown, Contrast, RotateCcw } from "lucide-react";
import { useId, useRef, useState } from "react";

import { SHELL_CONTENT_CLASS } from "@/components/layout/shell-styles";
import type { Locale } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { A11Y_COOKIE, DEFAULT_A11Y_PREFS, isDefaultA11yPrefs, serializeA11yPrefs, textPercent, type A11yParts, type A11yPrefs, type A11yTextSize } from "@/modules/accessibility/prefs";
import type { A11yBarLabels } from "@/modules/accessibility/types";

const CHIP =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:border-foreground";
const CHIP_ON = "border-foreground bg-foreground text-background";
const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** The visitor's choice in the vsg_a11y preference cookie (the standard look deletes it, so nothing is kept). */
function saveChoice(prefs: A11yPrefs, maxAgeSeconds: number) {
  const keep = !isDefaultA11yPrefs(prefs);
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${A11Y_COOKIE}=${keep ? serializeA11yPrefs(prefs) : ""}; path=/; max-age=${keep ? maxAgeSeconds : 0}; samesite=lax${secure}`;
}

/**
 * The bar's controls: text size as a radio group, high contrast and simple reading as toggle buttons, and Reset. Each
 * change updates the data attributes on the root at once (a11y.css follows them, no reload) and writes the cookie.
 * Below sm the controls sit behind one "Accessibility" disclosure button.
 */
export function A11yBarControls({
  surface,
  locale,
  labels,
  parts,
  prefs: saved,
  largestPercent,
  maxAgeSeconds,
}: {
  surface: "public" | "talent";
  locale: Locale;
  labels: A11yBarLabels;
  parts: A11yParts;
  prefs: A11yPrefs;
  largestPercent: number;
  maxAgeSeconds: number;
}) {
  const [prefs, setPrefs] = useState(saved);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const panelId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const percent = textPercent(prefs.text, largestPercent);
  const sizes: { value: A11yTextSize; glyph: string; label: string }[] = [
    { value: "standard", glyph: "A", label: labels.textStandard },
    { value: "large", glyph: "A+", label: labels.textLarge },
    { value: "larger", glyph: "A++", label: labels.textLarger },
  ];

  function choose(next: A11yPrefs) {
    setPrefs(next);
    saveChoice(next, maxAgeSeconds);
    setMessage(isDefaultA11yPrefs(next) ? labels.resetDone : labels.saved);
  }

  /** Reset hides its own button, so keyboard focus moves to the first control instead of being lost. */
  function reset() {
    choose(DEFAULT_A11Y_PREFS);
    panelRef.current?.querySelector<HTMLElement>('input[value="standard"], button[aria-pressed]')?.focus();
  }

  return (
    <div
      role="region"
      aria-label={labels.region}
      lang={locale}
      data-a11y-bar={surface}
      data-a11y-text={percent ?? undefined}
      data-a11y-contrast={prefs.contrast ? "1" : undefined}
      data-a11y-reading={prefs.reading ? "1" : undefined}
      className="border-b border-border bg-surface-subtle print:hidden"
    >
      <div className={cn(surface === "public" ? "container-page" : SHELL_CONTENT_CLASS, "flex flex-wrap items-center gap-x-4 gap-y-2 py-1.5")}>
        <span className="hidden items-center gap-1.5 text-sm font-semibold text-foreground sm:inline-flex">
          <Accessibility aria-hidden="true" className="size-4" />
          {labels.toggle}
        </span>
        <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)} className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-foreground sm:hidden", FOCUS)}>
          <Accessibility aria-hidden="true" className="size-4" />
          {labels.toggle}
          <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
        </button>

        <div id={panelId} ref={panelRef} className={cn(open ? "flex" : "hidden", "w-full flex-wrap items-center gap-x-4 gap-y-2 pb-1.5 sm:flex sm:w-auto sm:flex-1 sm:pb-0")}>
          {parts.text ? (
            <fieldset className="flex flex-wrap items-center gap-2">
              <legend className="sr-only">{labels.textLegend}</legend>
              <span aria-hidden="true" className="text-sm text-muted-foreground">
                {labels.textLegend}
              </span>
              {sizes.map((size) => (
                <label key={size.value}>
                  <input
                    type="radio"
                    name={`a11y-text-${surface}`}
                    value={size.value}
                    checked={prefs.text === size.value}
                    onChange={() => choose({ ...prefs, text: size.value })}
                    className="peer sr-only"
                  />
                  <span className={cn(CHIP, "peer-checked:border-foreground peer-checked:bg-foreground peer-checked:text-background peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring")}>
                    {prefs.text === size.value ? <Check aria-hidden="true" className="size-4" /> : null}
                    <span aria-hidden="true" className="font-bold">
                      {size.glyph}
                    </span>
                    {size.label}
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}
          {parts.contrast ? (
            <button type="button" aria-pressed={prefs.contrast} onClick={() => choose({ ...prefs, contrast: !prefs.contrast })} className={cn(CHIP, FOCUS, prefs.contrast && CHIP_ON)}>
              {prefs.contrast ? <Check aria-hidden="true" className="size-4" /> : <Contrast aria-hidden="true" className="size-4" />}
              {labels.contrast}
            </button>
          ) : null}
          {parts.reading ? (
            <button type="button" aria-pressed={prefs.reading} onClick={() => choose({ ...prefs, reading: !prefs.reading })} className={cn(CHIP, FOCUS, prefs.reading && CHIP_ON)}>
              {prefs.reading ? <Check aria-hidden="true" className="size-4" /> : <BookOpenText aria-hidden="true" className="size-4" />}
              {labels.reading}
            </button>
          ) : null}
          {isDefaultA11yPrefs(prefs) ? null : (
            <button type="button" onClick={reset} className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-foreground underline-offset-4 hover:underline", FOCUS)}>
              <RotateCcw aria-hidden="true" className="size-4" />
              {labels.reset}
            </button>
          )}
          <p className="text-xs text-muted-foreground sm:ms-auto">{labels.note}</p>
        </div>
        <p role="status" className="sr-only">
          {message}
        </p>
      </div>
    </div>
  );
}
