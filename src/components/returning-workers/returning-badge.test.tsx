import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ReturningBadge } from "./returning-badge";

describe("ReturningBadge", () => {
  it("says what it is in words, not only in colour", () => {
    const html = renderToStaticMarkup(<ReturningBadge flag={{ returnId: "r1", status: "available", label: "Back · available now" }} className="mt-1" />);
    expect(html).toContain("Returning worker:");
    expect(html).toContain(`<span data-testid="returning-badge">Back · available now</span>`);
    expect(html).toContain("mt-1");
  });

  it("uses a different tone for a worker still abroad", () => {
    const back = renderToStaticMarkup(<ReturningBadge flag={{ returnId: "r1", status: "available", label: "Back" }} />);
    const abroad = renderToStaticMarkup(<ReturningBadge flag={{ returnId: "r2", status: "abroad", label: "Abroad · contract ends 1 Mar 2027" }} />);
    expect(abroad).toContain("Abroad · contract ends 1 Mar 2027");
    expect(abroad.replace(/>[^<]*</g, "><")).not.toBe(back.replace(/>[^<]*</g, "><"));
  });
});
