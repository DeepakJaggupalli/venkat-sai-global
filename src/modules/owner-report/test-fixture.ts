/**
 * A built report for the unit tests (pdf, email): every figure kind, with the period and figures of the default week.
 */
import { reportRange } from "./periods";
import { buildSection, SECTION_DEFS } from "./sections";
import type { CountPair, CurrencyTotal, OwnerReport } from "./types";

export const FIXTURE_NOW = new Date("2026-12-11T04:30:00.000Z");

export function fixtureReport(sectionKeys?: string[]): OwnerReport {
  const range = reportRange("week", undefined, FIXTURE_NOW);
  const counts = new Map<string, CountPair>();
  SECTION_DEFS.forEach((s, i) => s.metrics.forEach((m, j) => counts.set(m.key, { current: i + j + 1, previous: i })));
  const money = new Map<string, { current: CurrencyTotal[]; previous: CurrencyTotal[] | null }>([
    [
      "inv.issued",
      {
        current: [
          { currency: "AED", count: 2, amountMinor: 1_250_000 },
          { currency: "INR", count: 1, amountMinor: 4_500_000 },
        ],
        previous: [{ currency: "AED", count: 1, amountMinor: 500_000 }],
      },
    ],
    ["inv.overdue_now", { current: [{ currency: "INR", count: 1, amountMinor: 100_000 }], previous: null }],
  ]);
  const defs = sectionKeys ? SECTION_DEFS.filter((s) => sectionKeys.includes(s.key)) : SECTION_DEFS;
  return { range, sections: defs.map((d) => buildSection(d, range, { counts, money }, () => true)), generatedAt: FIXTURE_NOW };
}
