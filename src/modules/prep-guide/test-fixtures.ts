/**
 * TEST-ONLY helpers for the prep-guide unit tests (module, components and the Command Centre sheet). Never import
 * from application code.
 */
import { PREP_GUIDE_TEXT } from "./english";
import { PREP_GUIDE_TE } from "./translations/te";
import { PREP_SECTION_IDS, type PrepGuideText, type PrepGuideTranslation, type PrepSectionId, type PrepSectionText } from "./types";

/** Every string in a value with its dotted path ("sections.bring.items.2"), in object order. */
export function stringLeaves(value: unknown, path = ""): [path: string, text: string][] {
  const at = (key: string | number) => (path ? `${path}.${key}` : String(key));
  if (typeof value === "string") return [[path, value]];
  if (Array.isArray(value)) return value.flatMap((v, i) => stringLeaves(v, at(i)));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => stringLeaves(v, at(k)));
  return [];
}

function sections(make: (id: PrepSectionId) => PrepSectionText): PrepGuideText["sections"] {
  return Object.fromEntries(PREP_SECTION_IDS.map((id) => [id, make(id)])) as PrepGuideText["sections"];
}

/** A small English guide: two points per section, one question in "answers" and a closing note in "bring". */
export const FIXTURE_EN: PrepGuideText = {
  metaTitle: "Fixture guide",
  metaDescription: "Fixture guide description.",
  eyebrow: "Fixture",
  h1: "Fixture guide heading",
  intro: ["Fixture introduction."],
  sections: sections((id) => ({
    heading: `Heading ${id}`,
    paragraphs: [`Paragraph ${id}.`],
    items: [`First point ${id}.`, `Second point ${id}.`],
    ...(id === "answers" ? { qa: [{ question: "Fixture question?", answer: "Fixture answer." }], itemsHeading: "Fixture list heading" } : {}),
    ...(id === "bring" ? { note: "Fixture note." } : {}),
  })),
  labels: PREP_GUIDE_TEXT.labels,
};

/** The fixture in Telugu, with the real Telugu labels. */
export const FIXTURE_TE_TEXT: PrepGuideText = {
  metaTitle: "ఫిక్స్చర్ గైడ్",
  metaDescription: "ఫిక్స్చర్ గైడ్ వివరణ.",
  eyebrow: "ఫిక్స్చర్",
  h1: "ఫిక్స్చర్ గైడ్ శీర్షిక",
  intro: ["ఫిక్స్చర్ పరిచయం."],
  sections: sections((id) => ({
    heading: `శీర్షిక ${id}`,
    paragraphs: [`పేరా ${id}.`],
    items: [`మొదటి అంశం ${id}.`, `రెండో అంశం ${id}.`],
    ...(id === "answers" ? { qa: [{ question: "ఫిక్స్చర్ ప్రశ్న?", answer: "ఫిక్స్చర్ జవాబు." }], itemsHeading: "ఫిక్స్చర్ జాబితా శీర్షిక" } : {}),
    ...(id === "bring" ? { note: "ఫిక్స్చర్ నోట్." } : {}),
  })),
  labels: PREP_GUIDE_TE.text.labels,
};

export const FIXTURE_TE: PrepGuideTranslation = { locale: "te", review: null, text: FIXTURE_TE_TEXT };
