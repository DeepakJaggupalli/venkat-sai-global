import { MoneyText } from "@/components/shared/money-text";
import { formatMarginPercent } from "@/modules/requirement-costs/profit";

/** Profit in its own currency; a loss also says "(loss)" so colour is never the only signal. */
export function ProfitAmount({ amountMinor, currency }: { amountMinor: number; currency: string }) {
  if (amountMinor >= 0) return <MoneyText amountMinor={amountMinor} currency={currency} tabular />;
  return (
    <span className="whitespace-nowrap text-danger-strong">
      <MoneyText amountMinor={amountMinor} currency={currency} tabular /> (loss)
    </span>
  );
}

/** Margin as "75.0%", or a dash when nothing was invoiced (no margin to show). */
export function MarginText({ basisPoints }: { basisPoints: number | null }) {
  if (basisPoints === null) {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">—</span>
        <span className="sr-only">No margin</span>
      </span>
    );
  }
  return <span className="tabular-nums">{formatMarginPercent(basisPoints)}%</span>;
}
