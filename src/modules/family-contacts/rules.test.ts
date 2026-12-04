import { describe, expect, it } from "vitest";

import {
  FAMILY_CONSENT_SOURCES,
  FAMILY_CONTACT_CHANNELS,
  FAMILY_CONTACT_LANGUAGES,
  FAMILY_MESSAGE_KINDS,
  FAMILY_MESSAGE_ROUTES,
  FAMILY_MESSAGE_STATUSES,
  FAMILY_RELATIONS,
} from "@/db/schema/worker-family-contacts";
import { isTrackablePath } from "@/modules/analytics/privacy-rules";
import { hasSecretLink } from "@/modules/notifications/channels";

import { familyT } from "./i18n";
import {
  autoSmsAllowed,
  chooseRoute,
  countryLabel,
  displayFirstName,
  FAMILY_CHANNEL_VALUES,
  FAMILY_CONSENT_SOURCE_VALUES,
  FAMILY_LANGUAGE_VALUES,
  FAMILY_MESSAGE_KIND_VALUES,
  FAMILY_MESSAGE_ROUTE_VALUES,
  FAMILY_MESSAGE_STATUS_VALUES,
  FAMILY_RELATION_VALUES,
  familyMessageText,
  familyReporterLabel,
  isFamilyStatus,
  isoDateIn,
  nextFreeSlot,
  retentionVerdict,
} from "./rules";

const DAY = 86_400_000;

describe("displayFirstName", () => {
  it("skips initials and keeps the first real name", () => {
    expect(displayFirstName("K. Ramesh")).toBe("Ramesh");
    expect(displayFirstName("B Srinivas Rao")).toBe("Srinivas");
    expect(displayFirstName("Sita")).toBe("Sita");
    expect(displayFirstName("  K.V. Lakshmi Devi ")).toBe("Lakshmi");
    // Only initials: the first word stays.
    expect(displayFirstName("K. V.")).toBe("K.");
  });
});

describe("stages, slots and routes", () => {
  it("allows Visa, Ticket and Departed only", () => {
    for (const s of ["visa", "ticket", "departed"]) expect(isFamilyStatus(s), s).toBe(true);
    for (const s of ["received", "selected", "medical", "not_suitable", "on_hold", null, undefined]) expect(isFamilyStatus(s), String(s)).toBe(false);
  });

  it("fills slot 1 first, then 2, then none", () => {
    expect(nextFreeSlot([])).toBe(1);
    expect(nextFreeSlot([1])).toBe(2);
    expect(nextFreeSlot([2])).toBe(1);
    expect(nextFreeSlot([1, 2])).toBeNull();
  });

  it("sends WhatsApp through staff and SMS automatically only when it can", () => {
    expect(chooseRoute("whatsapp", true)).toBe("staff_whatsapp");
    expect(chooseRoute("whatsapp", false)).toBe("staff_whatsapp");
    expect(chooseRoute("sms", true)).toBe("sms_auto");
    expect(chooseRoute("sms", false)).toBe("staff_whatsapp");
  });

  it("allows automatic SMS with the switch on and a real provider in production", () => {
    expect(autoSmsAllowed({ smsSwitchOn: false, smsProvider: "msg91", production: true })).toBe(false);
    expect(autoSmsAllowed({ smsSwitchOn: true, smsProvider: "dev", production: true })).toBe(false);
    expect(autoSmsAllowed({ smsSwitchOn: true, smsProvider: "dev", production: false })).toBe(true);
    expect(autoSmsAllowed({ smsSwitchOn: true, smsProvider: "msg91", production: true })).toBe(true);
  });
});

describe("retentionVerdict", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  const createdAt = new Date("2024-01-01T00:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * DAY);

  it("keeps departed workers' contacts for keepDays after departure", () => {
    expect(retentionVerdict({ status: "departed", statusChangedAt: ago(729), createdAt, now, keepDays: 730 })).toBe("keep");
    expect(retentionVerdict({ status: "departed", statusChangedAt: ago(731), createdAt, now, keepDays: 730 })).toBe("after_travel");
    expect(retentionVerdict({ status: "departed", statusChangedAt: ago(100), createdAt, now, keepDays: 90 })).toBe("after_travel");
  });

  it("bounds a plan that stalls at Visa or Ticket by keepDays too", () => {
    expect(retentionVerdict({ status: "visa", statusChangedAt: ago(100), createdAt, now, keepDays: 730 })).toBe("keep");
    expect(retentionVerdict({ status: "visa", statusChangedAt: ago(2000), createdAt, now, keepDays: 730 })).toBe("after_travel");
    expect(retentionVerdict({ status: "ticket", statusChangedAt: ago(731), createdAt, now, keepDays: 730 })).toBe("after_travel");
    // No stage date: counted from when the CV arrived (createdAt is over 730 days before now).
    expect(retentionVerdict({ status: "ticket", statusChangedAt: null, createdAt, now, keepDays: 730 })).toBe("after_travel");
    expect(retentionVerdict({ status: "ticket", statusChangedAt: null, createdAt: ago(10), now, keepDays: 730 })).toBe("keep");
  });

  it("deletes 30 days after a CV leaves the travel stages, using createdAt when there is no stage date", () => {
    expect(retentionVerdict({ status: "not_suitable", statusChangedAt: ago(29), createdAt, now, keepDays: 730 })).toBe("keep");
    expect(retentionVerdict({ status: "on_hold", statusChangedAt: ago(31), createdAt, now, keepDays: 730 })).toBe("not_travelling");
    expect(retentionVerdict({ status: "selected", statusChangedAt: null, createdAt: ago(10), now, keepDays: 730 })).toBe("keep");
    expect(retentionVerdict({ status: "selected", statusChangedAt: null, createdAt: ago(40), now, keepDays: 730 })).toBe("not_travelling");
  });
});

describe("familyMessageText", () => {
  const url = "https://example.test/family/abc.def";

  it("renders both messages in every language, with the link last, short and calm", () => {
    for (const locale of FAMILY_LANGUAGE_VALUES) {
      const t = familyT(locale);
      for (const kind of FAMILY_MESSAGE_KIND_VALUES) {
        const text = familyMessageText(t, kind, { familyName: " Lakshmi ", workerName: "Ramesh", date: "1 Dec 2026", url });
        expect(text, `${locale} ${kind}`).toContain("Lakshmi");
        expect(text, `${locale} ${kind}`).toContain("Ramesh");
        expect(text.endsWith(url), `${locale} ${kind}`).toBe(true);
        expect(text.slice(0, -url.length).length, `${locale} ${kind}`).toBeLessThanOrEqual(500);
        expect(text, `${locale} ${kind}`).not.toMatch(/[!{}]/);
        if (kind === "checkin_safe") expect(text).toContain("1 Dec 2026");
      }
    }
  });
});

describe("labels and dates", () => {
  it("names countries in the page language, with fallbacks", () => {
    expect(countryLabel("AE", "United Arab Emirates", "en")).toBe("United Arab Emirates");
    expect(countryLabel("ae", null, "hi")).not.toBe("AE");
    expect(countryLabel("SA", null, "te")).not.toBe("SA");
    expect(countryLabel("XQ", "Somewhere", "en")).toBe("Somewhere");
    expect(countryLabel("XQ", null, "en")).toBe("XQ");
    expect(countryLabel(null, "Qatar", "te")).toBe("Qatar");
    expect(countryLabel(null, null, "en")).toBeNull();
  });

  it("labels the reporter for staff and dates SMS data in the business time zone", () => {
    expect(familyReporterLabel(" Lakshmi ", "Mother")).toBe("Lakshmi (Mother)");
    expect(isoDateIn(new Date("2026-12-03T20:00:00Z"), "Asia/Kolkata")).toBe("2026-12-04");
    expect(isoDateIn(new Date("2026-12-03T20:00:00Z"), "UTC")).toBe("2026-12-03");
  });
});

describe("shared rules", () => {
  it("keeps the client-side enum copies equal to the schema", () => {
    expect([...FAMILY_RELATION_VALUES]).toEqual([...FAMILY_RELATIONS]);
    expect([...FAMILY_CHANNEL_VALUES]).toEqual([...FAMILY_CONTACT_CHANNELS]);
    expect([...FAMILY_LANGUAGE_VALUES]).toEqual([...FAMILY_CONTACT_LANGUAGES]);
    expect([...FAMILY_CONSENT_SOURCE_VALUES]).toEqual([...FAMILY_CONSENT_SOURCES]);
    expect([...FAMILY_MESSAGE_KIND_VALUES]).toEqual([...FAMILY_MESSAGE_KINDS]);
    expect([...FAMILY_MESSAGE_ROUTE_VALUES]).toEqual([...FAMILY_MESSAGE_ROUTES]);
    expect([...FAMILY_MESSAGE_STATUS_VALUES]).toEqual([...FAMILY_MESSAGE_STATUSES]);
  });

  it("strips the private family link from stored notification payloads", () => {
    expect(hasSecretLink("family.contact_added")).toBe(true);
    expect(hasSecretLink("family.checkin_safe")).toBe(true);
    expect(hasSecretLink("family.cannot_reach")).toBe(false);
  });

  it("never tracks family pages or check-in pages", () => {
    expect(isTrackablePath("/family/abc.def")).toBe(false);
    expect(isTrackablePath("/checkin/ABCDEFGHJK23")).toBe(false);
    expect(isTrackablePath("/families")).toBe(true);
  });
});
