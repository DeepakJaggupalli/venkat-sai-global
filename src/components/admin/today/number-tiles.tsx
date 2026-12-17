import type { LucideIcon } from "lucide-react";
import Link from "next/link";

import { isAttentionValue, type StatTileTone } from "@/components/dashboard/stat-tile";
import { cn } from "@/lib/utils";

/** The same figure as a home StatTile (label, live value, link, hint), drawn smaller. */
export type NumberTile = {
  key: string;
  label: string;
  /** A live count, a preformatted string (money with its currency, never added across currencies), or null. */
  value: number | string | null;
  href: string;
  icon: LucideIcon;
  hint?: string;
  tone?: StatTileTone;
  attentionLabel?: string;
};

const COUNT = new Intl.NumberFormat("en-IN");

/**
 * "Numbers" on the Command Centre home while the Today board is on: the "Needs your attention" and "Business at a
 * glance" tiles, same figures and links, in compact rows below the board. Server component.
 */
export function NumbersSection({ attention, glance }: { attention: readonly NumberTile[]; glance: readonly NumberTile[] }) {
  if (attention.length === 0 && glance.length === 0) return null;
  return (
    <section aria-labelledby="dash-numbers" data-testid="today-numbers" className="space-y-4">
      <div className="space-y-1">
        <h2 id="dash-numbers" className="font-heading text-foreground text-lg font-bold">
          Numbers
        </h2>
        <p className="text-muted-foreground text-sm text-pretty">Live counts. Each number opens the list behind it.</p>
      </div>
      <NumberGroup id="dash-attention" title="Needs your attention" tiles={attention} />
      <NumberGroup id="dash-glance" title="Business at a glance" tiles={glance} />
    </section>
  );
}

function NumberGroup({ id, title, tiles }: { id: string; title: string; tiles: readonly NumberTile[] }) {
  if (tiles.length === 0) return null;
  return (
    <div className="space-y-2">
      <h3 id={id} className="text-muted-foreground text-[13px] font-semibold">
        {title}
      </h3>
      <ul aria-labelledby={id} className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {tiles.map((tile) => (
          <li key={tile.key} className="min-w-0">
            <NumberTileLink tile={tile} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function NumberTileLink({ tile }: { tile: NumberTile }) {
  const { label, value, href, icon: Icon, hint, tone = "default", attentionLabel = "Needs action" } = tile;
  const attention = isAttentionValue(tone, value);
  const empty = value === null || (typeof value === "string" && value.trim() === "");
  return (
    <Link
      href={href}
      data-attention={attention || undefined}
      className={cn(
        "flex h-full min-h-11 min-w-0 flex-col gap-1 rounded-2xl border bg-white px-3 py-2.5 transition-colors duration-150 motion-reduce:transition-none",
        "hover:bg-surface-subtle focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2",
        attention ? "border-[color:color-mix(in_oklab,var(--warning),white_55%)]" : "border-border",
      )}
    >
      <span className="flex items-center gap-2">
        <Icon aria-hidden="true" className={cn("size-4 shrink-0", attention ? "text-warning-strong" : tone === "positive" ? "text-success-strong" : "text-accent-text")} />
        <span className="font-display text-foreground text-xl leading-none tabular-nums">
          {empty ? (
            <>
              <span aria-hidden="true">—</span>
              <span className="sr-only">Not available</span>
            </>
          ) : typeof value === "number" ? (
            COUNT.format(value)
          ) : (
            value
          )}
        </span>
        {attention ? <span className="text-warning-strong ml-auto text-[11px] font-semibold whitespace-nowrap">{attentionLabel}</span> : null}
      </span>
      <span className="text-foreground/80 text-[13px] leading-snug font-medium text-pretty">{label}</span>
      {hint ? <span className="text-muted-foreground text-xs leading-snug text-pretty">{hint}</span> : null}
    </Link>
  );
}
