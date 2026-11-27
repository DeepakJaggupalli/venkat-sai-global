import { describe, expect, it } from "vitest";

import { formatInr, upiDeepLink } from "./content";

describe("UPI helpers", () => {
  it("formats rupees with the currency code", () => {
    expect(formatInr(150000, "INR")).toBe("INR 1,500");
    expect(formatInr(150050, "INR")).toBe("INR 1,500.50");
  });

  it("builds a upi://pay link with amount, currency and note", () => {
    const link = upiDeepLink({ vpa: "venkatsai@okaxis", payee: "Venkat Sai Welding Works", amountMinor: 150000, note: "Trade test fee ABC" });
    expect(link.startsWith("upi://pay?")).toBe(true);
    const q = new URLSearchParams(link.slice("upi://pay?".length));
    expect(q.get("pa")).toBe("venkatsai@okaxis");
    expect(q.get("am")).toBe("1500.00");
    expect(q.get("cu")).toBe("INR");
    expect(link).not.toContain("+");
  });
});
