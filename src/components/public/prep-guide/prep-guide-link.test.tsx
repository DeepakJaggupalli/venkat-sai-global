import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { on } = vi.hoisted(() => ({ on: new Set<string>() }));
vi.mock("@/modules/settings/feature-gate", () => ({ featureOn: vi.fn(async (key: string) => on.has(key)) }));

import { PrepGuideLink } from "./prep-guide-link";

const render = async (props: Parameters<typeof PrepGuideLink>[0]) => renderToStaticMarkup(await PrepGuideLink(props));

describe("PrepGuideLink", () => {
  beforeEach(() => on.clear());

  it("is hidden while the guide is switched off", async () => {
    expect(await render({})).toBe("");
    expect(await render({ variant: "box" })).toBe("");
    expect(await render({ kind: "interview" })).toBe("");
  });

  it("links to the bare guide path, with no booking details", async () => {
    on.add("site.prep_guide");
    const html = await render({});
    expect(html).toContain('href="/prepare"');
    expect(html).toContain('data-testid="prep-guide-link"');
    expect(html).toContain("How the interview and trade test work, and what to bring");
  });

  it("shows for interview days and trade tests, not for training seats", async () => {
    on.add("site.prep_guide");
    expect(await render({ kind: "training" })).toBe("");
    expect(await render({ kind: "interview", className: "mt-5" })).toContain('href="/prepare"');
    expect(await render({ kind: "trade_test" })).toContain('data-testid="prep-guide-link"');
  });

  it("has a box with its own heading for the trade pages", async () => {
    on.add("site.prep_guide");
    const html = await render({ variant: "box" });
    expect(html).toContain('data-testid="prep-guide-box"');
    expect(html).toContain('aria-labelledby="prep-guide-heading"');
    expect(html).toMatch(/<h2 id="prep-guide-heading"[^>]*>.*Getting ready for the interview and trade test<\/h2>/);
    expect(html).toContain('href="/prepare"');
  });
});
