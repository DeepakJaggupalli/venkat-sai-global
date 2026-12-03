"use client";

import { Printer } from "lucide-react";

/** Prints the page (or saves it as PDF from the print dialog), with every collapsed section opened first. */
export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => {
        document.querySelectorAll("main details").forEach((d) => d.setAttribute("open", ""));
        window.print();
      }}
      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-border bg-white px-6 text-base font-semibold text-foreground transition-colors hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring print:hidden"
      data-testid="print-page"
    >
      <Printer aria-hidden="true" className="size-5" />
      {label}
    </button>
  );
}
