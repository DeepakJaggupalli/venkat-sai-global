import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PREP_GUIDE_TEXT } from "@/modules/prep-guide/english";
import { prepReviewCode, prepTranslationStatus } from "@/modules/prep-guide/localise";
import { prepGuideSheetRows } from "@/modules/prep-guide/sheet";
import { PREP_GUIDE_TE } from "@/modules/prep-guide/translations/te";

import { PrepReviewSheet, PrepStateBadge } from "./review-sheet";

describe("PrepReviewSheet", () => {
  it("puts every line in English next to the translation, with the review code to sign", () => {
    const status = prepTranslationStatus("te", { hi: null, te: PREP_GUIDE_TE });
    const rows = prepGuideSheetRows(PREP_GUIDE_TEXT, PREP_GUIDE_TE.text);
    const html = renderToStaticMarkup(<PrepReviewSheet locale="te" status={status} rows={rows} />);
    expect(html.match(/data-testid="prep-sheet-row"/g)).toHaveLength(rows.length);
    expect(html).toContain(prepReviewCode(PREP_GUIDE_TE.text));
    expect(html).toMatch(/[0-9A-F]{4}-[0-9A-F]{4}/);
    expect(html).toContain('Telugu (<span lang="te">తెలుగు</span>)');
    expect(html).toContain(PREP_GUIDE_TEXT.sections["never-pay"].paragraphs[0]);
    expect(html).toContain(PREP_GUIDE_TE.text.sections["never-pay"].paragraphs[0]);
    expect(html).toContain(`${rows.length} of ${rows.length} translated`);
    expect(html).toContain("Keep in English letters");
    // A draft says so in words.
    expect(html).toContain("Not checked");
    expect(html).not.toContain("Not translated<");
  });

  it("marks every line 'Not translated' when there is no translation", () => {
    const status = prepTranslationStatus("hi", { hi: null, te: null });
    const rows = prepGuideSheetRows(PREP_GUIDE_TEXT, null);
    const html = renderToStaticMarkup(<PrepReviewSheet locale="hi" status={status} rows={rows} />);
    expect(html.match(/>Not translated<\/td>/g)).toHaveLength(rows.length);
    expect(html).toContain("No translation yet");
    expect(html).toContain(`0 of ${rows.length} translated`);
  });
});

describe("PrepStateBadge", () => {
  it("names each state in words, with the check date when live", () => {
    const review = { checkedOn: "2026-11-02", checkedBy: "Telugu-speaking safety officer", code: prepReviewCode(PREP_GUIDE_TE.text) };
    const live = { ...PREP_GUIDE_TE, review };
    expect(renderToStaticMarkup(<PrepStateBadge status={{ state: "published", translation: live, code: review.code }} />)).toContain("Live (checked 2 Nov 2026)");
    expect(renderToStaticMarkup(<PrepStateBadge status={{ state: "draft", translation: PREP_GUIDE_TE, code: review.code }} />)).toContain("Not checked");
    expect(renderToStaticMarkup(<PrepStateBadge status={{ state: "stale", translation: live, code: "0000-0000" }} />)).toContain("Changed since check (not live)");
    expect(renderToStaticMarkup(<PrepStateBadge status={{ state: "missing", translation: null, code: null }} />)).toContain("Not translated");
  });
});
