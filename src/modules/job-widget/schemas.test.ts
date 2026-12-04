import { describe, expect, it } from "vitest";

import { parseWidgetParams, sanitizePartnerRef } from "./schemas";

const parse = (query: string) => parseWidgetParams(new URLSearchParams(query));

describe("parseWidgetParams", () => {
  it("uses the defaults without parameters", () => {
    expect(parse("")).toEqual({ limit: 5, trade: null, country: null, theme: "light", ref: null });
  });

  it("reads every option and normalises case and spaces", () => {
    expect(parse("limit=3&trade=%20Pipe-Fitter%20&country=sa&theme=DARK&ref=Govt%20ITI,%20Vizag")).toEqual({
      limit: 3,
      trade: "pipe-fitter",
      country: "SA",
      theme: "dark",
      ref: "govt-iti-vizag",
    });
  });

  it("clamps the number of openings to 1-10 and falls back to 5 for anything else", () => {
    expect(parse("limit=20").limit).toBe(10);
    expect(parse("limit=0").limit).toBe(1);
    expect(parse("limit=07").limit).toBe(7);
    for (const bad of ["abc", "-3", "2.5", "", "99999"]) expect(parse(`limit=${bad}`).limit).toBe(5);
  });

  it("drops invalid filters instead of failing", () => {
    expect(parse("trade=welder%3Cscript%3E&country=UAE&theme=blue")).toEqual({ limit: 5, trade: null, country: null, theme: "light", ref: null });
    expect(parse(`trade=${"a".repeat(61)}`).trade).toBeNull();
    expect(parse("country=1A").country).toBeNull();
  });

  it("takes the first value of a repeated parameter", () => {
    expect(parse("limit=2&limit=9").limit).toBe(2);
  });
});

describe("sanitizePartnerRef", () => {
  it("turns any text into a short lower-case slug", () => {
    expect(sanitizePartnerRef("Govt ITI, Vizag")).toBe("govt-iti-vizag");
    expect(sanitizePartnerRef("  Andhra Polytechnic (Kakinada)  ")).toBe("andhra-polytechnic-kakinada");
    expect(sanitizePartnerRef('"><script>alert(1)</script>')).toBe("script-alert-1-script");
    expect(sanitizePartnerRef("x".repeat(80))).toHaveLength(60);
  });

  it("is null when nothing usable is left", () => {
    for (const value of [null, undefined, "", "   ", "@@!!", "---"]) expect(sanitizePartnerRef(value)).toBeNull();
  });
});
