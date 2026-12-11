import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PREP_SECTIONS, prepLinkHref } from "@/modules/prep-guide/content";
import { FIXTURE_TE_TEXT } from "@/modules/prep-guide/test-fixtures";
import { PREP_LINK_KEYS, PREP_SECTION_IDS, type PrepLinkKey } from "@/modules/prep-guide/types";

import { PrepGuideBody, PrepReviewNote, type PrepGuideLinks } from "./guide-body";

const ALL_LINKS: PrepGuideLinks = Object.fromEntries(PREP_LINK_KEYS.map((k) => [k, prepLinkHref(k, "te")]));
const labels = FIXTURE_TE_TEXT.labels;

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!.replace(/&amp;/g, "&"));
}

const render = (links: PrepGuideLinks = ALL_LINKS) => renderToStaticMarkup(<PrepGuideBody text={FIXTURE_TE_TEXT} layout={PREP_SECTIONS} links={links} />);

describe("PrepGuideBody", () => {
  it("gives every section heading its anchor, in page order", () => {
    const html = render();
    const ids = [...html.matchAll(/<h2 id="(prep-[a-z-]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(PREP_SECTION_IDS.map((id) => `prep-${id}`));
    for (const id of PREP_SECTION_IDS) expect(html).toContain(`aria-labelledby="prep-${id}"`);
  });

  it("numbers the steps in an ordered list and gives the checklist hidden tick boxes", () => {
    const html = render();
    const steps = html.slice(html.indexOf('data-section="how-it-works"'), html.indexOf('data-section="interview"'));
    expect(steps).toContain("<ol");
    expect(steps).toMatch(/<span aria-hidden="true"[^>]*>1<\/span>/);
    const checklist = html.slice(html.indexOf('data-section="bring"'), html.indexOf('data-section="checks"'));
    expect(checklist).toMatch(/<ul role="list"[^>]*data-testid="prep-checklist"/);
    expect(checklist.match(/<span aria-hidden="true" class="[^"]*border-2/g)).toHaveLength(FIXTURE_TE_TEXT.sections.bring.items.length);
    expect(checklist).toContain(FIXTURE_TE_TEXT.sections.bring.note);
  });

  it("puts each question in a card under an h3 with the answer lead-in, then the questions to ask", () => {
    const html = render();
    const answers = FIXTURE_TE_TEXT.sections.answers;
    expect(html).toContain(`<h3 class="font-heading text-lg font-semibold text-foreground">${answers.qa![0]!.question}</h3>`);
    expect(html).toContain(`${labels.honestAnswer}:</strong> ${answers.qa![0]!.answer}`);
    expect(html).toContain(`>${answers.itemsHeading}</h3>`);
    expect(html.match(/data-prep-card=""/g)).toHaveLength(answers.qa!.length);
  });

  it("names official sources in the page language, opening safely in a new tab", () => {
    const html = render();
    const tradeTest = html.slice(html.indexOf('data-section="trade-test"'), html.indexOf('data-section="bring"'));
    expect(tradeTest).toContain(`<span>${labels.source}</span>`);
    const neverPay = html.slice(html.indexOf('data-section="never-pay"'), html.indexOf('data-section="after"'));
    expect(neverPay).toContain(`<span>${labels.sources}</span>`);
    expect(neverPay.match(/rel="noopener noreferrer nofollow"/g)).toHaveLength(3);
    expect(neverPay).toContain(`<span class="sr-only"> ${labels.newTab}</span>`);
    expect(neverPay).toContain('target="_blank"');
  });

  it("shows only the links it is given, labelled in the page language", () => {
    expect(hrefs(render())).toEqual(expect.arrayContaining(["/send-cv", "/practice-tests?lang=te", "/practice-tests/site-safety?lang=te", "/safe-recruitment?lang=te"]));
    const withoutBook: PrepGuideLinks = Object.fromEntries(Object.entries(ALL_LINKS).filter(([key]) => key !== "book"));
    const html = render(withoutBook);
    expect(hrefs(html)).not.toContain("/book");
    expect(html).not.toContain(labels.links.book);
    expect(html).toContain(labels.links.practiceTests);
    const none: Partial<Record<PrepLinkKey, string>> = {};
    expect(hrefs(render(none)).filter((h) => h.startsWith("/"))).toEqual([]);
  });

  it("keeps the warning card text dark, never warning-coloured text on white", () => {
    const html = render();
    const neverPay = html.slice(html.lastIndexOf("<section", html.indexOf('data-section="never-pay"')), html.indexOf('data-section="after"'));
    expect(neverPay).toContain("border-warning/40 bg-white");
    // The only warning-coloured element is the decorative icon.
    const coloured = [...html.matchAll(/<(\w+)[^>]*class="[^"]*\btext-warning(?!-)[^"]*"[^>]*>/g)].map((m) => m[0]);
    expect(coloured).toHaveLength(1);
    expect(coloured[0]).toMatch(/^<svg/);
    expect(coloured[0]).toContain('aria-hidden="true"');
  });
});

describe("PrepReviewNote", () => {
  it("puts the review date inside the localised sentence", () => {
    const html = renderToStaticMarkup(<PrepReviewNote text={labels.reviewNote} reviewedOn="2026-12-11" locale="te" />);
    expect(html).toContain('<time dateTime="2026-12-11">');
    expect(html).not.toContain("{date}");
    const [before] = labels.reviewNote.split("{date}");
    expect(html).toContain(before);
  });
});
