import { describe, expect, it } from "vitest";

import { EMBED_HEIGHT, embedPath, embedSnippet, trackedPath } from "./links";
import { parseWidgetParams, type WidgetOptions } from "./schemas";

const DEFAULTS: WidgetOptions = { limit: 5, trade: null, country: null, theme: "light", ref: null };

describe("embedPath", () => {
  it("leaves out default values", () => {
    expect(embedPath(DEFAULTS)).toBe("/embed/openings");
  });

  it("writes every chosen option, with the partner reference sanitised", () => {
    expect(embedPath({ limit: 3, trade: "welder", country: "AE", theme: "dark", ref: "Govt ITI Vizag" })).toBe("/embed/openings?limit=3&trade=welder&country=AE&theme=dark&ref=govt-iti-vizag");
  });

  it("round-trips through the widget's own parser", () => {
    const options: WidgetOptions = { limit: 8, trade: "pipe-fitter", country: "QA", theme: "dark", ref: "aditya-iti" };
    expect(parseWidgetParams(new URL(embedPath(options), "https://x.example").searchParams)).toEqual(options);
  });
});

describe("embedSnippet", () => {
  it("is an iframe with the agreed attributes and an escaped address", () => {
    const snippet = embedSnippet("https://venkatsai.example/embed/openings?limit=3&trade=welder");
    expect(snippet).toBe(
      `<iframe src="https://venkatsai.example/embed/openings?limit=3&amp;trade=welder" width="100%" height="${EMBED_HEIGHT}" style="border:0" loading="lazy" title="Latest openings from Venkat Sai Global"></iframe>`,
    );
  });

  it("cannot be broken out of by the address", () => {
    expect(embedSnippet('https://x.example/"><script>')).not.toContain('"><script>');
  });
});

describe("trackedPath", () => {
  it("adds the widget's UTM tags, with the partner as campaign", () => {
    expect(trackedPath("/requirements/welders-dubai", "aditya-iti")).toBe("/requirements/welders-dubai?utm_source=job_widget&utm_medium=embed&utm_campaign=aditya-iti");
  });

  it("keeps an existing query and has no campaign without a partner", () => {
    expect(trackedPath("/requirements?country=SA", null)).toBe("/requirements?country=SA&utm_source=job_widget&utm_medium=embed");
    expect(trackedPath("/", "  ")).toBe("/?utm_source=job_widget&utm_medium=embed");
  });

  it("sanitises the campaign value", () => {
    expect(trackedPath("/", "Govt ITI & Polytechnic")).toBe("/?utm_source=job_widget&utm_medium=embed&utm_campaign=govt-iti-and-polytechnic");
  });
});
