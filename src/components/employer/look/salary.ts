/**
 * Salary as one plain phrase for the Employer Portal (client-safe): "AED 1,500 to 1,800 a month". Always with its own
 * currency; amounts in different currencies are never added or compared.
 */
const PERIOD_PHRASES: Record<string, string> = {
  hour: "an hour",
  day: "a day",
  week: "a week",
  month: "a month",
  year: "a year",
  project: "for the project",
};

const amount = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);

/** Major units (e.g. 1500 for AED 1,500). Null when there is no amount or no currency. */
export function salaryPhrase(min: number | null | undefined, max: number | null | undefined, currency: string | null | undefined, period?: string | null): string | null {
  const lo = typeof min === "number" && Number.isFinite(min) ? min : null;
  const hi = typeof max === "number" && Number.isFinite(max) ? max : null;
  if (!currency || (lo === null && hi === null)) return null;
  const range =
    lo !== null && hi !== null
      ? lo === hi
        ? `${currency} ${amount(lo)}`
        : `${currency} ${amount(lo)} to ${amount(hi)}`
      : lo !== null
        ? `From ${currency} ${amount(lo)}`
        : `Up to ${currency} ${amount(hi as number)}`;
  const per = period ? PERIOD_PHRASES[period] : undefined;
  return per ? `${range} ${per}` : range;
}

/** Form text (major units as typed) to a number, or null when blank or not a number. */
export function amountFromText(text: string | null | undefined): number | null {
  const trimmed = text?.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}
