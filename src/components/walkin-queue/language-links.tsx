import Link from "next/link";

import { LOCALES, LOCALE_LABELS, type Locale } from "@/i18n/config";
import { cn } from "@/lib/utils";

/** English / Hindi / Telugu links of a door or ticket page (`?lang=`), as on the worker check-in page. */
export function QueueLanguageLinks({ path, locale, label }: { path: string; locale: Locale; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}:</span>
      {LOCALES.map((l) => (
        <Link
          key={l}
          href={`${path}?lang=${l}`}
          hrefLang={l}
          lang={l}
          aria-current={l === locale ? "true" : undefined}
          className={cn("rounded-full border px-3 py-1 font-medium transition-colors", l === locale ? "border-navy bg-navy text-white" : "border-border bg-white text-foreground hover:border-navy/40")}
        >
          {LOCALE_LABELS[l].label}
        </Link>
      ))}
    </nav>
  );
}
