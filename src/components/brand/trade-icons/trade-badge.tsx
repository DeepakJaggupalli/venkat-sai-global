import { cn } from "@/lib/utils";

import { TradeIcon } from "./trade-icon";

/**
 * The trade's icon in a soft accent tile (decorative: the trade or job name is written next to it). By trade slug or
 * by free text, as `TradeIcon`; neither, or no match, gives the generic toolbox.
 */
export function TradeTile({ slug, text, className }: { slug?: string | null; text?: string; className?: string }) {
  return (
    <span aria-hidden="true" className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal-soft text-teal-strong", className)}>
      <TradeIcon slug={slug} text={text} className="size-5" />
    </span>
  );
}

/** The trade's icon in a soft accent tile with the trade name as text (hero meta row of trade pages). */
export function TradeBadge({ trade, className }: { trade: { slug: string; name: string }; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-medium text-foreground", className)} data-testid="trade-badge">
      <TradeTile slug={trade.slug} />
      {trade.name}
    </span>
  );
}
