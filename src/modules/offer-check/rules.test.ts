import { describe, expect, it } from "vitest";

import {
  approxInrMinor,
  assessOffer,
  composeOfferCheckTicket,
  FLAG_RULES,
  formatRateInr,
  isRateOld,
  MAX_MONTHLY_AMOUNT,
  minorToAmountInput,
  OFFER_COMMENT_MAX,
  OFFER_FLAG_KEYS,
  OFFER_ITEM_GROUPS,
  OFFER_ITEM_KEYS,
  OFFER_LINK_KEYS,
  OFFER_SUMMARY_MAX,
  offerCheckHref,
  offerLinkHref,
  offerSummaryText,
  parseAmountInput,
  parseRateInput,
  rateInputValue,
  takeHome,
  usableRates,
} from "./rules";
import type { OfferAnswers } from "./types";

const answers = (a: Partial<OfferAnswers> = {}): OfferAnswers => ({ items: {}, flags: {}, ...a });
const DAY = 86_400_000;

describe("offer checker rules", () => {
  it("groups every offer point once, in tuple order", () => {
    expect(Object.values(OFFER_ITEM_GROUPS).flat()).toEqual([...OFFER_ITEM_KEYS]);
    expect(OFFER_ITEM_KEYS).toHaveLength(19);
    expect(OFFER_FLAG_KEYS).toHaveLength(8);
  });

  it("links only to our safety pages and official government sites, in the page language", () => {
    for (const key of OFFER_LINK_KEYS) {
      const href = offerLinkHref(key, "te");
      expect(href.startsWith("/safe-recruitment?lang=te#") || href.startsWith("/verify-staff?lang=te#") || /^https:\/\/[a-z.]*(gov\.in)\b/.test(href), href).toBe(true);
    }
    expect(offerLinkHref("reportFake", "hi")).toBe("/verify-staff?lang=hi#report");
    expect(offerLinkHref("safeRecruitmentSigns", "en")).toBe("/safe-recruitment?lang=en#warning-signs");
    expect(offerCheckHref()).toBe("/check-my-offer");
    expect(offerCheckHref("hi")).toBe("/check-my-offer?lang=hi");
  });

  it("gives red flags for dangerous answers and 'worth checking' for not sure", () => {
    const a = assessOffer(answers({ flags: { fee_demanded: "yes", worker_pays_costs: "yes", visit_visa: "yes", sign_today: "not_sure", salary_differs: "no" } }));
    expect(a.red).toEqual(["fee_demanded", "worker_pays_costs", "visit_visa"]);
    expect(a.check).toEqual(["sign_today"]);
    expect(a.verdict).toBe("red_flags");
  });

  it("reads the eMigrate registration question the other way round", () => {
    expect(assessOffer(answers({ flags: { no_registration_shown: "no" } })).red).toEqual(["no_registration_shown"]);
    expect(assessOffer(answers({ flags: { no_registration_shown: "yes" } })).red).toEqual([]);
    expect(assessOffer(answers({ flags: { no_registration_shown: "not_sure" } })).check).toEqual(["no_registration_shown"]);
  });

  it("lists missing, unclear and unanswered points in tuple order", () => {
    const a = assessOffer(answers({ items: { air_ticket: "missing", employer_name: "clear", overtime: "unclear", food: "missing", job_title: "unclear" } }));
    expect(a.missing).toEqual(["food", "air_ticket"]);
    expect(a.unclear).toEqual(["job_title", "overtime"]);
    expect(a.clearCount).toBe(1);
    expect(a.unanswered).toHaveLength(14);
    expect(a.unanswered[0]).toBe("work_location");
    expect(a.verdict).toBe("ask_first");
  });

  it("orders verdicts red_flags over ask_first over all_written", () => {
    const allClear = Object.fromEntries(OFFER_ITEM_KEYS.map((k) => [k, "clear"])) as OfferAnswers["items"];
    const safeFlags = Object.fromEntries(OFFER_FLAG_KEYS.map((k) => [k, k === "no_registration_shown" ? "yes" : "no"])) as OfferAnswers["flags"];
    expect(assessOffer({ items: allClear, flags: safeFlags }).verdict).toBe("all_written");
    expect(assessOffer({ items: { ...allClear, probation: "unclear" }, flags: safeFlags }).verdict).toBe("ask_first");
    expect(assessOffer({ items: { ...allClear, probation: "unclear" }, flags: { ...safeFlags, passport_kept: "yes" } }).verdict).toBe("red_flags");
    expect(assessOffer({ items: allClear, flags: { ...safeFlags, passport_kept: "not_sure" } }).verdict).toBe("ask_first");
  });

  it("treats an empty answer set as everything unanswered", () => {
    const a = assessOffer(answers());
    expect(a.unanswered).toEqual([...OFFER_ITEM_KEYS]);
    expect(a.unansweredFlags).toEqual([...OFFER_FLAG_KEYS]);
    expect(a).toMatchObject({ red: [], check: [], missing: [], unclear: [], clearCount: 0, total: 19, verdict: "ask_first" });
  });

  it("parses rates from 1 to 1000 rupees with at most 4 decimals", () => {
    expect(parseRateInput("22.7512")).toBe(227_512);
    expect(parseRateInput("22.75")).toBe(227_500);
    expect(parseRateInput(" 1 ")).toBe(10_000);
    expect(parseRateInput("1000")).toBe(10_000_000);
    for (const bad of ["0", "0.5", "1000.5", "22.75123", "-1", "abc", "", "1,000", "22."]) expect(parseRateInput(bad), bad).toBeNull();
  });

  it("shows rates for the input and for people", () => {
    expect(rateInputValue(227_500)).toBe("22.75");
    expect(rateInputValue(227_512)).toBe("22.7512");
    expect(rateInputValue(10_000)).toBe("1.00");
    expect(formatRateInr(227_500)).toBe("₹22.75");
    expect(formatRateInr(2_800_000)).toBe("₹280.00");
  });

  it("converts to rupees with integer maths, rounded to the nearest 100", () => {
    expect(approxInrMinor(150_000, "AED", 227_512)).toBe(3_410_000);
    expect(approxInrMinor(250_500, "KWD", 2_800_000)).toBe(7_010_000);
    expect(approxInrMinor(160_000, "AED", 227_500)).toBe(3_640_000);
    expect(approxInrMinor(-1, "AED", 227_500)).toBeNull();
    expect(approxInrMinor(100, "AED", 5)).toBeNull();
    // The largest amounts at the highest rate stay exact.
    const largest = approxInrMinor(2 * MAX_MONTHLY_AMOUNT * 1000, "BHD", 10_000_000);
    expect(largest).toBe(2 * MAX_MONTHLY_AMOUNT * 1000 * 100);
    expect(Number.isSafeInteger(largest)).toBe(true);
  });

  it("works out take-home pay in one currency and flags a negative result", () => {
    expect(takeHome({ basicMinor: 150_000, allowancesMinor: 20_000, costsMinor: 10_000 })).toEqual({ totalMinor: 160_000, negative: false });
    expect(takeHome({ basicMinor: 10_000, allowancesMinor: 0, costsMinor: 20_000 })).toEqual({ totalMinor: -10_000, negative: true });
  });

  it("parses converter amounts with the currency's decimals and the monthly limit", () => {
    expect(parseAmountInput("1,500.5", "AED")).toBe(150_050);
    expect(parseAmountInput("250.500", "KWD")).toBe(250_500);
    expect(parseAmountInput("250.500", "AED")).toBeNull();
    expect(parseAmountInput(String(MAX_MONTHLY_AMOUNT + 1), "SAR")).toBeNull();
    expect(parseAmountInput("-5", "SAR")).toBeNull();
    expect(minorToAmountInput(160_000, "AED")).toBe("1600.00");
    expect(minorToAmountInput(250_500, "KWD")).toBe("250.500");
  });

  it("keeps only usable rates, in Gulf order", () => {
    const setAt = "2026-12-10T10:00:00.000Z";
    const rates = usableRates({
      SAR: { rateE4: 223_000, setAt },
      AED: { rateE4: 227_500, setAt },
      USD: { rateE4: 850_000, setAt },
      QAR: { rateE4: 5, setAt },
      OMR: { rateE4: 2_170_000, setAt: "not a date" },
      KWD: { rateE4: 2_800_000.5, setAt },
      BHD: "22",
    });
    expect(rates).toEqual([
      { currency: "AED", rateE4: 227_500, setAt },
      { currency: "SAR", rateE4: 223_000, setAt },
    ]);
    expect(usableRates(null)).toEqual([]);
    expect(usableRates([])).toEqual([]);
  });

  it("calls a rate old after 30 days", () => {
    const setAt = "2026-11-01T00:00:00.000Z";
    expect(isRateOld(setAt, new Date(Date.parse(setAt) + 30 * DAY))).toBe(false);
    expect(isRateOld(setAt, new Date(Date.parse(setAt) + 31 * DAY))).toBe(true);
  });
});

describe("offer check ticket and WhatsApp summary", () => {
  const a = assessOffer(answers({ items: { employer_name: "clear", air_ticket: "missing", overtime: "unclear" }, flags: { fee_demanded: "yes", sign_today: "not_sure" } }));

  it("writes an English subject with counts and only the lines that were given", () => {
    const t = composeOfferCheckTicket({ assessment: a, locale: "te", contact: "phone" });
    expect(t.subject).toBe("Offer letter check: 1 red flag, 1 of 19 written clearly");
    expect(t.message).toContain("Worker's language: Telugu");
    expect(t.message).toContain("Someone asked the worker to pay money for the job, visa or offer letter");
    expect(t.message).toContain("Not written in the offer (1): Air ticket");
    expect(t.message).toContain("Written, but not clear (1): Overtime pay");
    expect(t.message).toContain("Worker not sure (1):");
    expect(t.message).not.toMatch(/Employer named|take-home|Worker's note/);
    expect(t.priority).toBe("high");
  });

  it("adds the employer, the take-home amount with the rate, and the note", () => {
    const rate = { currency: "AED" as const, rateE4: 227_500, setAt: "2026-12-10T10:00:00.000Z" };
    const t = composeOfferCheckTicket({ assessment: a, locale: "en", contact: "account", employerName: " Gulf Steel LLC ", comment: "x".repeat(OFFER_COMMENT_MAX + 50), salary: { amountMinor: 160_000, currency: "AED", rate } });
    expect(t.message).toContain("Employer named in the offer: Gulf Steel LLC");
    expect(t.message).toMatch(/Monthly take-home typed by the worker: AED\s?1,600\.00 \(about ₹36,400\.00 at 1 AED = ₹22\.75, rate set 10 Dec 2026\)/);
    expect(t.message).toContain("Signed-in account");
    expect(composeOfferCheckTicket({ assessment: a, locale: "en", contact: "accountPhone" }).message).toContain("Contact: Signed-in account; asked for a call on the phone number given");
    const note = t.message.split("Worker's note:\n")[1]!;
    expect(note.length).toBe(OFFER_COMMENT_MAX);
    expect(note.endsWith("…")).toBe(true);
    const noRate = composeOfferCheckTicket({ assessment: a, locale: "en", contact: "phone", salary: { amountMinor: 160_000, currency: "AED", rate: null } });
    expect(noRate.message).toContain("(no exchange rate set)");
  });

  it("is normal priority without a high-priority red flag", () => {
    for (const flag of OFFER_FLAG_KEYS) {
      const red = FLAG_RULES[flag].red[0]!;
      const t = composeOfferCheckTicket({ assessment: assessOffer(answers({ flags: { [flag]: red } })), locale: "en", contact: "phone" });
      expect(t.priority, flag).toBe(FLAG_RULES[flag].highPriority ? "high" : "normal");
    }
    expect(composeOfferCheckTicket({ assessment: assessOffer(answers({ items: { food: "missing" } })), locale: "en", contact: "phone" }).priority).toBe("normal");
  });

  it("keeps the WhatsApp summary short and free of contact details", () => {
    const all = assessOffer({
      items: Object.fromEntries(OFFER_ITEM_KEYS.map((k) => [k, "missing"])) as OfferAnswers["items"],
      flags: Object.fromEntries(OFFER_FLAG_KEYS.map((k) => [k, k === "no_registration_shown" ? "no" : "yes"])) as OfferAnswers["flags"],
    });
    const text = offerSummaryText(all, { takeHome: "AED 1,600.00" });
    expect(text.length).toBeLessThanOrEqual(OFFER_SUMMARY_MAX);
    expect(text).not.toMatch(/\+\d{6,}/);
    const short = offerSummaryText(a);
    expect(short).toContain("Written clearly: 1 of 19");
    expect(short).toContain("Not written: Air ticket");
  });
});
