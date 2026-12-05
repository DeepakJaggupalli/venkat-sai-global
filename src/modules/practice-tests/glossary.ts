/**
 * Words and numbers that a Hindi or Telugu practice test keeps exactly as in English (client-safe, pure).
 * translations.test.ts checks each translated field keeps every term and number of its English field, and the review
 * sheet lists them per question as "Kept in English letters". When the English tests gain a new abbreviation, the
 * glossary test fails until it is added here (or the English is reworded).
 */

/**
 * Abbreviations, standards, test positions, device, refrigerant and fixture codes: workers and documents on site use
 * them in Latin letters, so translations never transliterate them.
 */
export const LATIN_TERMS = [
  "SMAW",
  "MMA",
  "GTAW",
  "TIG",
  "GMAW",
  "MIG",
  "MAG",
  "WPS",
  "ASME",
  "AWS",
  "1G",
  "2G",
  "5G",
  "6G",
  "3D",
  "PPE",
  "LOTO",
  "MCB",
  "RCD",
  "RCCB",
  "GFCI",
  "AC",
  "DC",
  "HVAC",
  "BTU",
  "TR",
  "R-22",
  "LPG",
  "PVC",
  "CPVC",
  "PPR",
  "PTFE",
  "T&P",
  "SWL",
  "WLL",
  "WC",
] as const;
export type LatinTerm = (typeof LATIN_TERMS)[number];

/** Unit symbols that count as part of a number ("12 V", "3.5 kW"). Matched only right after a number. */
const UNIT_SYMBOLS = ["kWh", "kW", "kV", "mA", "mm", "cm", "kg", "Hz", "°C", "bar", "psi", "V", "A", "W", "m"] as const;

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Case-sensitive, on word boundaries (Latin letters and digits), with an optional plural "s" ("MCBs"). */
const TERM_PATTERN = new RegExp(
  `(?<![A-Za-z0-9])(${[...LATIN_TERMS]
    .sort((a, b) => b.length - a.length)
    .map(escape)
    .join("|")})s?(?![A-Za-z0-9])`,
  "g",
);

/**
 * A number not glued to a word ("6G", "R-22" and "3D" are terms), with thousands separators or decimals, and then
 * optionally a space and a unit symbol.
 */
const NUMBER_PATTERN = new RegExp(`(?<![A-Za-z0-9.,-])\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|(?<![A-Za-z0-9.,-])\\d+(?:\\.\\d+)?`, "g");
const UNIT_AFTER = new RegExp(`^ (${UNIT_SYMBOLS.map(escape).join("|")})(?![A-Za-z0-9])`);

/** The glossary terms in a text, each once, in order of first appearance. */
export function latinTermsIn(text: string): LatinTerm[] {
  const found = new Set<LatinTerm>();
  for (const m of text.matchAll(TERM_PATTERN)) found.add(m[1] as LatinTerm);
  return [...found];
}

/** Numbers in a text, with their unit symbol when one follows ("12 V", "2,000 W", "45"), each once. */
export function numberTokensIn(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(NUMBER_PATTERN)) {
    const end = (m.index ?? 0) + m[0].length;
    if (/^[A-Za-z0-9]/.test(text.slice(end))) continue;
    const unit = UNIT_AFTER.exec(text.slice(end));
    found.add(unit ? `${m[0]} ${unit[1]}` : m[0]);
  }
  return [...found];
}
