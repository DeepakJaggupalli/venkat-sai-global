import { Globe2 } from "lucide-react";

import { LOCALE_LABELS, LOCALES, type Locale } from "@/i18n/config";

/** English, हिन्दी, తెలుగు: switch the language of the person's document page (?lang=). Plain links, no script. */
export function DocumentsLanguageSwitch({ current, label }: { current: Locale; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2 text-sm">
      <Globe2 aria-hidden="true" className="size-4 text-muted-foreground" />
      {LOCALES.map((l) => (
        <a
          key={l}
          href={`?lang=${l}`}
          lang={l}
          aria-current={l === current ? "true" : undefined}
          className="inline-flex min-h-11 items-center rounded-full border border-border px-3 font-medium text-foreground hover:border-teal/50 aria-[current=true]:border-teal aria-[current=true]:bg-teal-soft"
        >
          {LOCALE_LABELS[l].label}
        </a>
      ))}
    </nav>
  );
}
