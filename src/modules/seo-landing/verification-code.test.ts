import { describe, expect, it } from "vitest";

import { cleanVerificationCode, isVerificationInputValid } from "./verification-code";

describe("search engine verification codes", () => {
  it("takes the code out of a pasted Google or Bing tag", () => {
    expect(cleanVerificationCode('<meta name="google-site-verification" content="AbC123_dEf-456xyz" />')).toBe("AbC123_dEf-456xyz");
    expect(cleanVerificationCode("<meta name='msvalidate.01' content='0123456789ABCDEF0123456789ABCDEF'>")).toBe("0123456789ABCDEF0123456789ABCDEF");
  });

  it("accepts a bare code and trims it", () => {
    expect(cleanVerificationCode("  AbC123_dEf-456xyz  ")).toBe("AbC123_dEf-456xyz");
  });

  it("rejects text that is not a code, but allows blank (removes the code)", () => {
    expect(cleanVerificationCode("<script>alert(1)</script>")).toBe("");
    expect(cleanVerificationCode("short")).toBe("");
    expect(isVerificationInputValid("not a code at all")).toBe(false);
    expect(isVerificationInputValid("")).toBe(true);
    expect(isVerificationInputValid(undefined)).toBe(true);
  });
});
