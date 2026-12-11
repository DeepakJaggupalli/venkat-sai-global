import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

import { checkerLabels, offerCheckT } from "@/modules/offer-check/i18n";
import { assessOffer, isOfficialLink, OFFER_LINK_KEYS, offerLinkHref } from "@/modules/offer-check/rules";
import type { OfferLink, OfferLinkKey } from "@/modules/offer-check/types";

import { CheckerResults } from "./checker-results";
import { computeTakeHome, TakeHomeConverter, type ConverterRate } from "./take-home-converter";

const t = offerCheckT("en");
const labels = checkerLabels(t, { keepDays: 180 });
const links = Object.fromEntries(OFFER_LINK_KEYS.map((key) => [key, { href: offerLinkHref(key, "en"), label: t(`link.${key}`), external: isOfficialLink(key) }])) as Record<OfferLinkKey, OfferLink>;
const rate: ConverterRate = { currency: "AED", rateE4: 227_500, setAt: "2026-12-10T10:00:00.000Z", old: false };

describe("offer checker results", () => {
  it("shows red flags with words and links, what is missing or unclear, and the questions to ask", () => {
    const assessment = assessOffer({ items: { employer_name: "clear", air_ticket: "missing", overtime: "unclear" }, flags: { fee_demanded: "yes" } });
    const html = renderToStaticMarkup(<CheckerResults assessment={assessment} labels={labels} links={links} />);
    expect(html).toContain("1 of 19 written clearly");
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("Red flag:");
    expect(html).toContain('href="/verify-staff?lang=en#report"');
    expect(html).toContain('href="/safe-recruitment?lang=en#warning-signs"');
    expect(html).toMatch(/href="https:\/\/cybercrime\.gov\.in" target="_blank" rel="noopener noreferrer"/);
    expect(html).toContain("(opens in a new tab)");
    expect(html).toContain("Not written in your offer");
    expect(html).toContain("Who pays my air ticket to go, and to come back home?");
    expect(html).toContain("How is overtime paid?");
    expect(html).toContain("This does not prove the job or the employer is genuine.");
  });

  it("leaves out links whose page is switched off", () => {
    const assessment = assessOffer({ items: {}, flags: { fee_demanded: "yes" } });
    const withoutStaffCheck = Object.fromEntries(Object.entries(links).filter(([key]) => key !== "reportFake" && key !== "verifyStaff"));
    const html = renderToStaticMarkup(<CheckerResults assessment={assessment} labels={labels} links={withoutStaffCheck} />);
    expect(html).not.toContain("/verify-staff");
    expect(html).toContain("/safe-recruitment?lang=en#warning-signs");
  });

  it("asks for answers first when nothing is answered", () => {
    const html = renderToStaticMarkup(<CheckerResults assessment={assessOffer({ items: {}, flags: {} })} labels={labels} links={links} />);
    expect(html).toContain(labels.result.empty);
    expect(html).not.toContain("does not prove");
  });
});

describe("take-home converter", () => {
  const values = { currency: "AED" as const, basic: "1500", allowances: "200", costs: "100" };

  it("works out the monthly amount in one currency and an approximate rupee amount with the rate's date", () => {
    const outcome = computeTakeHome(values, rate);
    expect(outcome.result).toMatchObject({ totalMinor: 160_000, negative: false, inrMinor: 3_640_000 });
    const html = renderToStaticMarkup(<TakeHomeConverter rates={[rate]} labels={labels.converter} intlLocale="en-IN" values={values} outcome={outcome} onChange={() => undefined} />);
    expect(html).toMatch(/AED\s?1,600\.00 a month/);
    expect(html).toContain("About ₹36,400 a month");
    expect(html).toContain("1 AED = ₹22.75, set by our office on 10 Dec 2026");
    expect(html).not.toContain("more than 30 days old");
  });

  it("flags invalid fields and costs above pay, and notes an old rate", () => {
    expect(computeTakeHome({ ...values, allowances: "abc" }, rate)).toEqual({ invalid: ["allowances"], tooLarge: false, result: null });
    expect(computeTakeHome({ ...values, basic: "" }, rate).result).toBeNull();
    const negative = computeTakeHome({ ...values, costs: "5000" }, rate);
    expect(negative.result).toMatchObject({ negative: true, inrMinor: null });
    const html = renderToStaticMarkup(<TakeHomeConverter rates={[{ ...rate, old: true }]} labels={labels.converter} intlLocale="en-IN" values={values} outcome={negative} onChange={() => undefined} />);
    expect(html).toContain("Your costs are more than your pay.");
    expect(html).toContain("more than 30 days old");
  });

  it("refuses a take-home above the monthly limit the send form accepts, and says so", () => {
    expect(computeTakeHome({ ...values, basic: "100000", allowances: "0", costs: "0" }, rate)).toMatchObject({ tooLarge: false, result: { totalMinor: 10_000_000 } });
    const outcome = computeTakeHome({ ...values, basic: "60000", allowances: "45000", costs: "0" }, rate);
    expect(outcome).toEqual({ invalid: [], tooLarge: true, result: null });
    const html = renderToStaticMarkup(<TakeHomeConverter rates={[rate]} labels={labels.converter} intlLocale="en-IN" values={values} outcome={outcome} onChange={() => undefined} />);
    expect(html).toContain('data-testid="convert-too-large"');
    expect(html).toContain("more than 1,00,000 a month");
    expect(html).not.toContain('data-testid="convert-total"');
  });
});
