import { ExternalLink, Languages, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { LOCALE_LABELS, type Locale } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { printedAddress } from "@/modules/country-guides/format";

/** One card of the practical guide: icon, heading and body; never split across printed pages. */
export function GuideCard({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <article aria-labelledby={id} className="rounded-3xl border border-border bg-white p-6 break-inside-avoid">
      <h3 id={id} className="flex items-center gap-2 font-heading text-lg font-semibold text-navy">
        <Icon aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
        {title}
      </h3>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-foreground">{children}</div>
    </article>
  );
}

/** An official website: opens in a new tab and prints its address, so the guide still works on paper. */
export function OfficialAddress({ href, label, external }: { href: string; label: string; external: string }) {
  return (
    <span className="flex flex-col">
      <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-teal-strong underline-offset-4 hover:underline">
        {label}
        <ExternalLink aria-hidden="true" className="size-3.5 shrink-0 print:hidden" />
        <span className="sr-only"> {external}</span>
      </a>
      <span className="text-xs text-muted-foreground">{printedAddress(href)}</span>
    </span>
  );
}

/**
 * The guide's own language links: `?lang=` keeps the visitor's saved choice, and the `#practical-guide` anchor brings
 * the reader back to the guide instead of the top of the country page. Hidden when printed.
 */
export function GuideLanguageSwitch({ path, anchor, locale, locales, label }: { path: string; anchor: string; locale: Locale; locales: readonly Locale[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2 text-sm print:hidden">
      <Languages aria-hidden="true" className="size-4 text-muted-foreground" />
      {locales.map((code) => (
        <Link
          key={code}
          href={`${path}?lang=${code}#${anchor}`}
          hrefLang={code}
          lang={code}
          aria-current={code === locale ? "true" : undefined}
          className={cn(
            "inline-flex min-h-9 items-center rounded-full border px-3 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
            code === locale ? "border-foreground bg-foreground text-white" : "border-border bg-white text-foreground hover:border-[#c9cdd5]",
          )}
        >
          {LOCALE_LABELS[code].label}
        </Link>
      ))}
    </nav>
  );
}
