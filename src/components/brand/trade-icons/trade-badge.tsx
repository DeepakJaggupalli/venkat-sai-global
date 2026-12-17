import { cn } from "@/lib/utils";

import { TradeIcon } from "./trade-icon";

/** The trade's icon in a soft accent tile with the trade name as text (hero meta row of trade pages). */
export function TradeBadge({ trade, className }: { trade: { slug: string; name: string }; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 font-medium text-foreground", className)} data-testid="trade-badge">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal-soft text-teal-strong">
        <TradeIcon slug={trade.slug} className="size-5" />
      </span>
      {trade.name}
    </span>
  );
}
