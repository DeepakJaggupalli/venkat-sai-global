import { describe, expect, it } from "vitest";

import { formDataToObject } from "@/lib/actions";

import { keepDaysSchema, offerAnswersSchema, offerRatesFormSchema, sendOfferCheckSchema } from "./schemas";

const ANSWERS = JSON.stringify({ items: { air_ticket: "missing" }, flags: { fee_demanded: "yes" } });

/** The send form as the browser posts it (FormData through formDataToObject, like createFormAction). */
function send(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ "answers:json": ANSWERS, consentToContact: "true", locale: "hi", ...fields })) fd.append(k, v);
  return sendOfferCheckSchema.safeParse(formDataToObject(fd));
}

describe("offer check schemas", () => {
  it("accepts known answers only, and at least one", () => {
    expect(offerAnswersSchema.safeParse({ items: { food: "clear" }, flags: {} }).success).toBe(true);
    expect(offerAnswersSchema.safeParse({ items: { salary_bonus: "clear" }, flags: {} }).success).toBe(false);
    expect(offerAnswersSchema.safeParse({ items: { food: "maybe" }, flags: {} }).success).toBe(false);
    expect(offerAnswersSchema.safeParse({ items: {}, flags: { fee_demanded: "clear" } }).success).toBe(false);
    expect(offerAnswersSchema.safeParse({ items: {}, flags: {}, verdict: "all_written" }).success).toBe(false);
    expect(offerAnswersSchema.safeParse({ items: {}, flags: {} }).success).toBe(false);
  });

  it("needs consent and normalises a guest phone to E.164", () => {
    const parsed = send({ phone: "98765 43210" });
    expect(parsed.success && parsed.data.phone).toBe("+919876543210");
    expect(parsed.success && parsed.data.locale).toBe("hi");
    const noConsent = send({ phone: "9876543210", consentToContact: "" });
    expect(noConsent.success).toBe(false);
    expect(noConsent.error?.issues.map((i) => i.path.join("."))).toContain("consentToContact");
    expect(send({ phone: "12345" }).success).toBe(false);
  });

  it("refuses answers with unknown keys, and a missing or empty answers object", () => {
    expect(send({ "answers:json": JSON.stringify({ items: { food: "clear", hacked: "clear" }, flags: {} }) }).success).toBe(false);
    expect(send({ "answers:json": JSON.stringify({ items: {}, flags: {} }) }).success).toBe(false);
    expect(send({ "answers:json": "not json" }).success).toBe(false);
  });

  it("takes the salary only in a Gulf currency and together with its amount", () => {
    const ok = send({ salaryAmount: "1600.00", salaryCurrency: "AED" });
    expect(ok.success && ok.data.salaryAmount).toBe(1600);
    expect(send({ salaryAmount: "1600", salaryCurrency: "USD" }).success).toBe(false);
    expect(send({ salaryAmount: "1600" }).success).toBe(false);
    expect(send({ salaryCurrency: "AED" }).success).toBe(false);
    expect(send({ salaryAmount: "100001", salaryCurrency: "AED" }).success).toBe(false);
    expect(send({ salaryAmount: "-5", salaryCurrency: "AED" }).success).toBe(false);
  });

  it("caps the free text", () => {
    expect(send({ comment: "x".repeat(1001) }).success).toBe(false);
    expect(send({ employerName: "x".repeat(121) }).success).toBe(false);
    expect(send({ name: "x".repeat(81) }).success).toBe(false);
  });

  it("reads exchange rates: blank removes, at most 4 decimals, 1 to 1000", () => {
    const parsed = offerRatesFormSchema.safeParse({ AED: "22.75", SAR: "", QAR: undefined, OMR: "217.1234", KWD: "280", BHD: " " });
    expect(parsed.success && parsed.data).toEqual({ AED: 227_500, SAR: null, QAR: null, OMR: 2_171_234, KWD: 2_800_000, BHD: null });
    for (const bad of ["22.75123", "0", "1001", "abc"]) {
      const r = offerRatesFormSchema.safeParse({ AED: bad });
      expect(r.success, bad).toBe(false);
      expect(r.error?.issues[0]?.path).toEqual(["AED"]);
    }
  });

  it("bounds the keep period to 30..730 days", () => {
    expect(keepDaysSchema.safeParse({ keepDays: "30" }).success).toBe(true);
    expect(keepDaysSchema.safeParse({ keepDays: "730" }).success).toBe(true);
    expect(keepDaysSchema.safeParse({ keepDays: "29" }).success).toBe(false);
    expect(keepDaysSchema.safeParse({ keepDays: "731" }).success).toBe(false);
    expect(keepDaysSchema.safeParse({ keepDays: "45.5" }).success).toBe(false);
  });
});
