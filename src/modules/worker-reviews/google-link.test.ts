import { describe, expect, it } from "vitest";

import { cleanGoogleReviewUrl, googleReviewMessage } from "./google-link";

describe("Google review link", () => {
  it("accepts https Google review and Maps links", () => {
    expect(cleanGoogleReviewUrl(" https://g.page/r/CabcDEF123/review ")).toBe("https://g.page/r/CabcDEF123/review");
    expect(cleanGoogleReviewUrl("https://search.google.com/local/writereview?placeid=ChIJ123")).toBe("https://search.google.com/local/writereview?placeid=ChIJ123");
    expect(cleanGoogleReviewUrl("https://maps.app.goo.gl/AbC123")).toBe("https://maps.app.goo.gl/AbC123");
  });

  it("refuses other sites, plain http and text", () => {
    expect(cleanGoogleReviewUrl("http://g.page/r/abc/review")).toBe("");
    expect(cleanGoogleReviewUrl("https://g.page.evil.example/review")).toBe("");
    expect(cleanGoogleReviewUrl("https://example.com/?u=https://g.page/r/abc")).toBe("");
    expect(cleanGoogleReviewUrl("leave us a review")).toBe("");
    expect(cleanGoogleReviewUrl("")).toBe("");
  });

  it("asks for an honest review in the WhatsApp message", () => {
    const text = googleReviewMessage("https://g.page/r/x/review", "Ravi");
    expect(text).toMatch(/^Hello Ravi,/);
    expect(text).toContain("honest experience");
    expect(text).toContain("https://g.page/r/x/review");
  });
});
