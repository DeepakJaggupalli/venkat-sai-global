import { describe, expect, it } from "vitest";

import { HELP_REQUEST_KINDS } from "@/db/schema/help-requests";
import { categoryChannelDefault, getEventMeta } from "@/modules/notifications/channels";
import { COUNTRIES } from "@/modules/seo-landing/registry";

import { KIND_URGENCY, orderCountryOptions, parseWorkerPhone, phoneLast4, REALERT_AFTER_MS, remindAfterMinutes, sentAgo, shouldRealert, workerStatusKey } from "./rules";

describe("shouldRealert", () => {
  const lastAlertedAt = new Date("2026-12-04T10:00:00Z");
  it("stays quiet within 10 minutes when the problem is the same", () => {
    expect(shouldRealert({ lastAlertedAt, now: new Date(lastAlertedAt.getTime() + REALERT_AFTER_MS - 1000), kindChanged: false })).toBe(false);
  });
  it("alerts again after 10 minutes", () => {
    expect(shouldRealert({ lastAlertedAt, now: new Date(lastAlertedAt.getTime() + REALERT_AFTER_MS), kindChanged: false })).toBe(true);
  });
  it("alerts at once when the problem changed", () => {
    expect(shouldRealert({ lastAlertedAt, now: new Date(lastAlertedAt.getTime() + 1000), kindChanged: true })).toBe(true);
  });
});

describe("remindAfterMinutes", () => {
  it("falls back to 30 for missing or unusable values", () => {
    for (const raw of [null, undefined, Number.NaN, "", "soon", {}, Number.POSITIVE_INFINITY]) expect(remindAfterMinutes(raw)).toBe(30);
  });
  it("keeps valid values and clamps to 5..720", () => {
    expect(remindAfterMinutes(45)).toBe(45);
    expect(remindAfterMinutes("60")).toBe(60);
    expect(remindAfterMinutes(1)).toBe(5);
    expect(remindAfterMinutes(-10)).toBe(5);
    expect(remindAfterMinutes(5000)).toBe(720);
    expect(remindAfterMinutes(12.6)).toBe(13);
  });
});

describe("parseWorkerPhone", () => {
  it("reads a local number in the worker's country", () => {
    expect(parseWorkerPhone("050 123 4567", "AE")).toBe("+971501234567");
    expect(parseWorkerPhone("050 123 4567", "ae")).toBe("+971501234567");
  });
  it("keeps numbers typed with a country code", () => {
    expect(parseWorkerPhone("+91 98765 43210", "AE")).toBe("+919876543210");
    expect(parseWorkerPhone("+966 50 123 4567", null)).toBe("+966501234567");
  });
  it("falls back to India when there is no country or the number does not fit it", () => {
    expect(parseWorkerPhone("98765 43210", null)).toBe("+919876543210");
    expect(parseWorkerPhone("98765 43210", "AE")).toBe("+919876543210");
    expect(parseWorkerPhone("98765 43210", "XX")).toBe("+919876543210");
  });
  it("returns null for junk or empty input", () => {
    for (const raw of ["", "   ", null, undefined, "abc", "12", "+1 000"]) expect(parseWorkerPhone(raw, "AE")).toBeNull();
  });
});

describe("phoneLast4", () => {
  it("returns only the last 4 digits", () => {
    expect(phoneLast4("+971501234567")).toBe("4567");
    expect(phoneLast4("12")).toBeNull();
    expect(phoneLast4(null)).toBeNull();
  });
});

describe("orderCountryOptions", () => {
  it("puts the Gulf countries first in registry order, then the rest unchanged, without duplicates", () => {
    const options = [
      { value: "IN", label: "India" },
      { value: "QA", label: "Qatar" },
      { value: "SG", label: "Singapore" },
      { value: "AE", label: "United Arab Emirates" },
      { value: "SA", label: "Saudi Arabia" },
      { value: "IN", label: "India" },
    ];
    const gulf = COUNTRIES.map((c) => c.countryCode).filter((code) => ["QA", "AE", "SA"].includes(code));
    expect(orderCountryOptions(options).map((o) => o.value)).toEqual([...gulf, "IN", "SG"]);
  });
});

describe("sentAgo", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  it.each(["en", "hi", "te"])("gives a minute and an hour text in %s", (locale) => {
    const minutes = sentAgo(new Date(now.getTime() - 5 * 60_000), now, locale);
    const hours = sentAgo(new Date(now.getTime() - 3 * 3_600_000), now, locale);
    expect(minutes.trim().length).toBeGreaterThan(0);
    expect(hours.trim().length).toBeGreaterThan(0);
    expect(minutes).not.toBe(hours);
  });
  it("reads naturally in English", () => {
    expect(sentAgo(new Date(now.getTime() - 5 * 60_000), now, "en")).toBe("5 minutes ago");
    expect(sentAgo(new Date(now.getTime() - 2 * 3_600_000), now, "en")).toBe("2 hours ago");
  });
});

describe("workerStatusKey and urgency", () => {
  it("maps statuses to what the worker may know", () => {
    expect(workerStatusKey("open")).toBe("waiting");
    expect(workerStatusKey("in_progress")).toBe("working");
    expect(workerStatusKey("resolved")).toBe("closed");
  });
  it("ranks every kind, with not safe and sick or injured first", () => {
    expect(Object.keys(KIND_URGENCY).sort()).toEqual([...HELP_REQUEST_KINDS].sort());
    const order = [...HELP_REQUEST_KINDS].sort((a, b) => KIND_URGENCY[a] - KIND_URGENCY[b]);
    expect(order.slice(0, 2)).toEqual(["unsafe", "health"]);
  });
});

describe("help.requested event", () => {
  it("adds SMS and WhatsApp per call, so the recruitment preference defaults stay off for those channels", () => {
    expect(getEventMeta("help.requested")).toMatchObject({ category: "recruitment", mandatory: true, defaultChannels: ["in_app", "email"] });
    expect(categoryChannelDefault("recruitment", "sms")).toBe(false);
    expect(categoryChannelDefault("recruitment", "whatsapp")).toBe(false);
  });
});
