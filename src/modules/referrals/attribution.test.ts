import { describe, expect, it } from "vitest";

import { localisedReferFailure, WORKER_REFER_ERROR_CODES, type WorkerReferErrorLabels } from "@/components/referrals/labels";
import { REFERRAL_OUTCOMES } from "@/db/schema/referral-attributions";
import { REFERRER_SOURCES } from "@/db/schema/referrals";

import { checkinReferralPath, clampMonthlyLimit, decideReferralOutcome, MONTHLY_LIMIT_DEFAULT, toWorkerReferralItem, workerShareHref } from "./attribution";
import { checkinReferralLinkSchema, NOT_COUNTED_OUTCOMES, REFERRAL_OUTCOME_LABELS, referralFiltersSchema, REFERRER_SOURCE_LABELS, REFERRER_SOURCE_VALUES } from "./schemas";

const facts = { selfReferral: false, alreadyKnown: false, countedThisMonth: 0, monthlyLimit: 10 };

describe("decideReferralOutcome", () => {
  it("counts a new friend below the limit", () => {
    expect(decideReferralOutcome(facts)).toBe("counted");
    expect(decideReferralOutcome({ ...facts, countedThisMonth: 9 })).toBe("counted");
  });

  it("stops at exactly the limit", () => {
    expect(decideReferralOutcome({ ...facts, countedThisMonth: 10 })).toBe("monthly_limit");
    expect(decideReferralOutcome({ ...facts, countedThisMonth: 1, monthlyLimit: 1 })).toBe("monthly_limit");
  });

  it("checks self-referral, then already known, then the limit", () => {
    expect(decideReferralOutcome({ selfReferral: true, alreadyKnown: true, countedThisMonth: 99, monthlyLimit: 1 })).toBe("self_referral");
    expect(decideReferralOutcome({ selfReferral: false, alreadyKnown: true, countedThisMonth: 99, monthlyLimit: 1 })).toBe("already_known");
  });
});

describe("clampMonthlyLimit", () => {
  it("keeps whole numbers from 1 to 100 and falls back to 10", () => {
    expect(clampMonthlyLimit(25)).toBe(25);
    expect(clampMonthlyLimit("7")).toBe(7);
    expect(clampMonthlyLimit(3.9)).toBe(3);
    expect(clampMonthlyLimit(0)).toBe(1);
    expect(clampMonthlyLimit(-5)).toBe(1);
    expect(clampMonthlyLimit(101)).toBe(100);
    for (const bad of [Number.NaN, Infinity, "", "ten", null, undefined, {}]) expect(clampMonthlyLimit(bad)).toBe(MONTHLY_LIMIT_DEFAULT);
  });
});

describe("toWorkerReferralItem", () => {
  it("shows the first name only and a plain stage", () => {
    expect(toWorkerReferralItem({ name: "K. Ravi Kumar", status: "received", createdAt: new Date("2026-12-01T10:00:00Z") })).toEqual({ firstName: "Ravi", stage: "received", appliedOn: "2026-12-01" });
    expect(toWorkerReferralItem({ name: "SURESH BABU NAIDU", status: "on_hold", createdAt: new Date("2026-12-01T10:00:00Z") }).firstName).toBe("Suresh");
    expect(toWorkerReferralItem({ name: "రవి కుమార్", status: "departed", createdAt: new Date("2026-12-01T10:00:00Z") })).toMatchObject({ firstName: "రవి", stage: "placed" });
    expect(toWorkerReferralItem({ name: "मोहन राव", status: "not_suitable", createdAt: new Date("2026-12-01T10:00:00Z") })).toMatchObject({ firstName: "मोहन", stage: "closed" });
    expect(toWorkerReferralItem({ name: "Anil", status: "visa", createdAt: new Date("2026-12-01T10:00:00Z") }).stage).toBe("in_progress");
  });

  it("dates the application in office time across the UTC midnight", () => {
    const lateUtc = new Date("2026-11-30T20:00:00Z"); // 1 December, 01:30 in India
    expect(toWorkerReferralItem({ name: "Ravi", status: "received", createdAt: lateUtc }).appliedOn).toBe("2026-12-01");
    expect(toWorkerReferralItem({ name: "Ravi", status: "received", createdAt: lateUtc }, "UTC").appliedOn).toBe("2026-11-30");
    expect(toWorkerReferralItem({ name: "Ravi", status: "received", createdAt: lateUtc }, "Not/AZone").appliedOn).toBe("2026-12-01");
  });
});

describe("links", () => {
  it("builds the check-in refer path with or without a language", () => {
    expect(checkinReferralPath("ABCDEF123456")).toBe("/checkin/ABCDEF123456/refer");
    expect(checkinReferralPath("ABCDEF123456", "te")).toBe("/checkin/ABCDEF123456/refer?lang=te");
  });

  it("encodes the share text and keeps the link last", () => {
    const href = workerShareHref("Apply free: https://example.test/r/7KQ2MX");
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(href.slice("https://wa.me/?text=".length))).toBe("Apply free: https://example.test/r/7KQ2MX");
    expect(href.endsWith(encodeURIComponent("https://example.test/r/7KQ2MX"))).toBe(true);
  });
});

describe("labels and filters", () => {
  it("labels every outcome and source, and lists every outcome but counted as not counted", () => {
    expect(Object.keys(REFERRAL_OUTCOME_LABELS).sort()).toEqual([...REFERRAL_OUTCOMES].sort());
    expect([...NOT_COUNTED_OUTCOMES].sort()).toEqual(REFERRAL_OUTCOMES.filter((o) => o !== "counted").sort());
    expect([...REFERRER_SOURCE_VALUES].sort()).toEqual([...REFERRER_SOURCES].sort());
    expect(Object.keys(REFERRER_SOURCE_LABELS).sort()).toEqual([...REFERRER_SOURCES].sort());
  });

  it("reads the Not counted view and its filters, ignoring invalid values", () => {
    expect(referralFiltersSchema.parse({ view: "not_counted", outcome: "monthly_limit", source: "people_portal" })).toMatchObject({ view: "not_counted", outcome: "monthly_limit", source: "people_portal" });
    expect(referralFiltersSchema.parse({ view: "x", outcome: "counted", source: "elsewhere" })).toMatchObject({ view: "referred", outcome: undefined, source: undefined });
  });

  it("accepts only a 12-character check-in code and a known language", () => {
    expect(checkinReferralLinkSchema.parse({ code: " abcdef123456 ", lang: "hi" })).toEqual({ code: "ABCDEF123456", lang: "hi" });
    expect(checkinReferralLinkSchema.parse({ code: "ABCDEF123456", lang: "xx" }).lang).toBeUndefined();
    expect(checkinReferralLinkSchema.safeParse({ code: "ABC" }).success).toBe(false);
  });
});

describe("localisedReferFailure", () => {
  const errors = Object.fromEntries([...WORKER_REFER_ERROR_CODES, "generic"].map((c) => [c, `<${c}>`])) as WorkerReferErrorLabels;

  it("replaces the English message with the worker's language", () => {
    expect(localisedReferFailure({ ok: false, error: "Paused", code: "paused" }, errors)).toEqual({ ok: false, error: "<paused>", code: "paused" });
    expect(localisedReferFailure({ ok: false, error: "Boom" }, errors)).toEqual({ ok: false, error: "<generic>", code: undefined });
    expect(localisedReferFailure({ ok: false, error: "Fix", fieldErrors: { code: ["Bad"] } }, errors)).toMatchObject({ error: "<generic>" });
  });

  it("leaves success and the empty state alone", () => {
    expect(localisedReferFailure(null, errors)).toBeNull();
    const done = { ok: true as const, data: { code: "7KQ2MX", url: "u", whatsappHref: "w" } };
    expect(localisedReferFailure(done, errors)).toBe(done);
  });
});
