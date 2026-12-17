const BUTTON =
  "inline-flex min-h-11 flex-1 basis-28 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold whitespace-nowrap transition-[background-color,border-color,transform] duration-150 hover:-translate-y-px active:translate-y-0 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 [&_svg]:size-4 [&_svg]:shrink-0";

/** Apply / WhatsApp pills of a requirement (poster cards and the homepage hero poster slideshow). */
export const POSTER_BUTTON_STYLES = {
  apply: `${BUTTON} group/apply bg-[var(--pub-ink)] text-white hover:bg-[var(--pub-ink-hover)]`,
  whatsapp: `${BUTTON} border border-border bg-white text-foreground hover:border-[var(--pub-line-strong)] hover:bg-surface-subtle`,
} as const;
