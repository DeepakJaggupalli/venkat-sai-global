/**
 * Words a Hindi or Telugu guide keeps exactly as in English (client-safe, pure). translations.test.ts checks that each
 * translated string keeps every term of its English string, and the review sheet lists them per line under "Keep in
 * English letters". When the English gains a new abbreviation, the glossary test fails until it is added here (or the
 * English is reworded). Numbers use numberTokensIn from the practice tests glossary.
 */

/** Abbreviations, portal and brand names that workers and documents use in Latin letters. */
export const PREP_LATIN_TERMS = ["PPE", "LOTO", "ECR", "PDOT", "eMigrate", "MADAD", "CV", "WhatsApp", "UAE", "PDF", "Venkat Sai"] as const;
export type PrepLatinTerm = (typeof PREP_LATIN_TERMS)[number];

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Case-sensitive, on Latin word boundaries, with an optional plural "s" ("CVs"); longest terms first. */
const TERM_PATTERN = new RegExp(
  `(?<![A-Za-z0-9])(${[...PREP_LATIN_TERMS]
    .sort((a, b) => b.length - a.length)
    .map(escape)
    .join("|")})s?(?![A-Za-z0-9])`,
  "g",
);

/** The glossary terms in a text, each once, in order of first appearance. */
export function prepLatinTermsIn(text: string): PrepLatinTerm[] {
  const found = new Set<PrepLatinTerm>();
  for (const m of text.matchAll(TERM_PATTERN)) found.add(m[1] as PrepLatinTerm);
  return [...found];
}

/** "{date}"-style placeholders in a text, each once. */
export function prepPlaceholdersIn(text: string): string[] {
  return [...new Set([...text.matchAll(/\{\w+\}/g)].map((m) => m[0]))];
}
