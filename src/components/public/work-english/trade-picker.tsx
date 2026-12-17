import Link from "next/link";

import { cn } from "@/lib/utils";

type PickerLink = { key: string; href: string; label: string; current: boolean };

const CHIP = "inline-flex min-h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * "Show the words for one trade": plain links (`?trade=<slug>`), so a chosen trade can be shared or printed on its own.
 * The current choice is marked with `aria-current` and a filled chip, never colour alone (the label stays the same).
 */
export function TradePicker({ title, hint, links }: { title: string; hint: string; links: readonly PickerLink[] }) {
  return (
    <nav aria-labelledby="work-english-trades" data-print="hide" data-testid="work-english-trades">
      <h2 id="work-english-trades" className="font-heading text-lg font-semibold text-navy">
        {title}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
      <ul className="mt-3 flex flex-wrap gap-2">
        {links.map((l) => (
          <li key={l.key}>
            <Link
              href={l.href}
              aria-current={l.current ? "page" : undefined}
              className={cn(CHIP, l.current ? "border-foreground bg-foreground text-white" : "border-border bg-white text-foreground hover:border-teal/50 hover:bg-teal-soft")}
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
