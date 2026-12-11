/**
 * Rows of the printable translation review sheet (client-safe, pure): every string of the guide once, English next to
 * the translation. "What you never pay for" and the safety basics come first, so the reviewer checks the honesty and
 * safety text while fresh; then the other sections in page order, the search texts, the page top and the labels.
 */
import { numberTokensIn } from "@/modules/practice-tests/glossary";

import { prepLatinTermsIn, prepPlaceholdersIn } from "./glossary";
import { PREP_SECTION_IDS, type PrepGuideLabels, type PrepGuideText, type PrepLinkKey, type PrepSectionId } from "./types";

export type PrepSheetRow = {
  /** Path of the string in PrepGuideText, e.g. "sections.never-pay.items.2". */
  key: string;
  /** Staff English name of the line, e.g. "What you never pay for: point 3". */
  part: string;
  english: string;
  /** null when there is no translation (or the translation lacks this line). */
  translated: string | null;
  /** Terms, numbers and placeholders the translation keeps exactly as written. */
  keepLatin: string[];
};

const SHEET_SECTION_ORDER: readonly PrepSectionId[] = ["never-pay", "safety", ...PREP_SECTION_IDS.filter((id) => id !== "never-pay" && id !== "safety")];

const LABEL_PARTS: Readonly<Record<Exclude<keyof PrepGuideLabels, "links">, string>> = {
  breadcrumbHome: "Breadcrumb: home",
  breadcrumb: "Breadcrumb: this page",
  language: "Language switch",
  print: "Print button",
  whatsapp: "WhatsApp button",
  whatsappMessage: "WhatsApp message (filled in for the visitor)",
  onThisPage: "Heading of the section list",
  source: "Before one official link",
  sources: "Before several official links",
  newTab: "Read out after an official link",
  honestAnswer: "Before each answer",
  checked: "Translation note (shown once checked)",
  readEnglish: "Link to the English version",
  reviewNote: "Note at the end of the guide",
  nextHeading: "Heading of the links beside the guide",
};

const LINK_PARTS: Readonly<Record<PrepLinkKey, string>> = {
  sendCv: "Link: send your CV",
  practiceTests: "Link: practice tests",
  siteSafetyTest: "Link: site safety practice test",
  book: "Link: book a trade test",
  beforeYouFly: "Link: before you fly",
  arabic: "Link: Arabic for work",
  safeRecruitment: "Link: safe recruitment",
  verifyStaff: "Link: verify our staff",
  verifyCertificate: "Link: check a certificate",
};

function keepLatin(english: string): string[] {
  return [...new Set([...prepLatinTermsIn(english), ...numberTokensIn(english), ...prepPlaceholdersIn(english)])];
}

function row(key: string, part: string, english: string, translated: string | null | undefined): PrepSheetRow {
  return { key, part, english, translated: translated ?? null, keepLatin: keepLatin(english) };
}

function sectionRows(id: PrepSectionId, en: PrepGuideText, tr: PrepGuideText | null): PrepSheetRow[] {
  const a = en.sections[id];
  const b = tr?.sections[id];
  const at = (part: string) => `${a.heading}: ${part}`;
  const key = (path: string) => `sections.${id}.${path}`;
  const rows = [row(key("heading"), at("heading"), a.heading, b?.heading)];
  a.paragraphs.forEach((p, i) => rows.push(row(key(`paragraphs.${i}`), at(`paragraph ${i + 1}`), p, b?.paragraphs[i])));
  (a.qa ?? []).forEach((q, i) => {
    rows.push(row(key(`qa.${i}.question`), at(`question ${i + 1}`), q.question, b?.qa?.[i]?.question));
    rows.push(row(key(`qa.${i}.answer`), at(`answer ${i + 1}`), q.answer, b?.qa?.[i]?.answer));
  });
  if (a.itemsHeading !== undefined) rows.push(row(key("itemsHeading"), at("list heading"), a.itemsHeading, b?.itemsHeading));
  a.items.forEach((item, i) => rows.push(row(key(`items.${i}`), at(`point ${i + 1}`), item, b?.items[i])));
  if (a.note !== undefined) rows.push(row(key("note"), at("closing note"), a.note, b?.note));
  return rows;
}

/** Every string of the guide, once, in reviewing order. `tr` is the translated text, or null when there is none. */
export function prepGuideSheetRows(en: PrepGuideText, tr: PrepGuideText | null): PrepSheetRow[] {
  const labels = Object.keys(LABEL_PARTS) as (keyof typeof LABEL_PARTS)[];
  const links = Object.keys(LINK_PARTS) as PrepLinkKey[];
  return [
    ...SHEET_SECTION_ORDER.flatMap((id) => sectionRows(id, en, tr)),
    row("metaTitle", "Search result title", en.metaTitle, tr?.metaTitle),
    row("metaDescription", "Search result description", en.metaDescription, tr?.metaDescription),
    row("eyebrow", "Label above the page heading", en.eyebrow, tr?.eyebrow),
    row("h1", "Page heading", en.h1, tr?.h1),
    ...en.intro.map((p, i) => row(`intro.${i}`, `Introduction: paragraph ${i + 1}`, p, tr?.intro[i])),
    ...labels.map((k) => row(`labels.${k}`, LABEL_PARTS[k], en.labels[k], tr?.labels[k])),
    ...links.map((k) => row(`labels.links.${k}`, LINK_PARTS[k], en.labels.links[k], tr?.labels.links[k])),
  ];
}
