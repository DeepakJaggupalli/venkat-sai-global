import { describe, expect, it } from "vitest";

import { CANDIDATE_DOCUMENT_TYPES } from "@/db/schema/candidates";
import { DOCUMENT_REQUEST_ITEM_KINDS, DOCUMENT_REQUEST_ITEM_STATUSES, DOCUMENT_REQUEST_LANGUAGES, DOCUMENT_REQUEST_STATUSES } from "@/db/schema/document-requests";

import {
  adminRequestHref,
  CANDIDATE_DOCUMENT_TYPE_FOR_KIND,
  canUploadItem,
  clampSetting,
  firstNameOf,
  isComplete,
  isLinkUsable,
  ITEM_PRESETS,
  ITEM_STATUS_LABELS,
  ITEM_STATUS_TONES,
  itemCounts,
  itemKey,
  LANGUAGE_LABELS,
  lastActivityAt,
  LINK_DAYS,
  linkExpiry,
  LIST_TAB_LABELS,
  LIST_TABS,
  MAX_REMINDERS,
  newRequestHref,
  nextWhatsappKind,
  personLinkPath,
  planItemMerge,
  reminderDue,
  REQUEST_STATUS_LABELS,
  REQUEST_STATUS_TONES,
  requestState,
  shouldRecordOpen,
  WHATSAPP_KIND_LABELS,
  WHATSAPP_KINDS,
} from "./rules";

const NOW = new Date("2026-12-11T06:00:00.000Z");
const H = 3600 * 1000;
const D = 24 * H;

describe("document request rules", () => {
  it("has a label and a tone for every status, language, tab and WhatsApp kind", () => {
    expect(Object.keys(REQUEST_STATUS_LABELS).sort()).toEqual([...DOCUMENT_REQUEST_STATUSES].sort());
    expect(Object.keys(REQUEST_STATUS_TONES).sort()).toEqual([...DOCUMENT_REQUEST_STATUSES].sort());
    expect(Object.keys(ITEM_STATUS_LABELS).sort()).toEqual([...DOCUMENT_REQUEST_ITEM_STATUSES].sort());
    expect(Object.keys(ITEM_STATUS_TONES).sort()).toEqual([...DOCUMENT_REQUEST_ITEM_STATUSES].sort());
    expect(Object.keys(LANGUAGE_LABELS).sort()).toEqual([...DOCUMENT_REQUEST_LANGUAGES].sort());
    expect(Object.keys(LIST_TAB_LABELS)).toEqual([...LIST_TABS]);
    expect(Object.keys(WHATSAPP_KIND_LABELS)).toEqual([...WHATSAPP_KINDS]);
  });

  it("expands the passport preset into the first and last page and covers every kind", () => {
    expect(ITEM_PRESETS.find((p) => p.key === "passport")?.items).toEqual([{ kind: "passport_first_page" }, { kind: "passport_last_page" }]);
    const kinds = new Set(ITEM_PRESETS.flatMap((p) => p.items.map((i) => i.kind)));
    for (const kind of DOCUMENT_REQUEST_ITEM_KINDS) expect(kinds.has(kind), kind).toBe(true);
  });

  it("maps every item kind to a profile document type", () => {
    for (const kind of DOCUMENT_REQUEST_ITEM_KINDS) expect(CANDIDATE_DOCUMENT_TYPES).toContain(CANDIDATE_DOCUMENT_TYPE_FOR_KIND[kind]);
    expect(CANDIDATE_DOCUMENT_TYPE_FOR_KIND.passport_last_page).toBe("passport");
    expect(CANDIDATE_DOCUMENT_TYPE_FOR_KIND.medical_report).toBe("medical");
    expect(CANDIDATE_DOCUMENT_TYPE_FOR_KIND.police_clearance).toBe("police_clearance");
  });

  it("clamps settings to their bounds", () => {
    expect(clampSetting(null, LINK_DAYS)).toBe(14);
    expect(clampSetting("abc", LINK_DAYS)).toBe(14);
    expect(clampSetting(0, LINK_DAYS)).toBe(1);
    expect(clampSetting(999, LINK_DAYS)).toBe(60);
    expect(clampSetting("7", LINK_DAYS)).toBe(7);
    expect(clampSetting(2.6, MAX_REMINDERS)).toBe(3);
  });

  it("builds paths", () => {
    expect(adminRequestHref("abc")).toBe("/admin/document-requests/abc");
    expect(personLinkPath("a.b-c_d")).toBe("/documents/a.b-c_d");
    expect(newRequestHref({ requirementId: "r1", shortlistId: "s1" })).toBe("/admin/document-requests/new?requirement=r1&shortlist=s1");
    expect(newRequestHref({ requirementId: "r1" })).toBe("/admin/document-requests/new?requirement=r1");
    expect(newRequestHref({ cvSubmissionId: "c1" })).toBe("/admin/document-requests/new?cv=c1");
    expect(newRequestHref({ candidateId: "p1" })).toBe("/admin/document-requests/new?candidate=p1");
  });

  it("merges new items into a request: new ones added once, not-needed ones asked again, others left", () => {
    const existing = [
      { kind: "photo" as const, title: null, status: "accepted" as const },
      { kind: "certificate" as const, title: "ITI welder", status: "not_needed" as const },
      { kind: "passport_first_page" as const, title: null, status: "needed" as const },
    ];
    const plan = planItemMerge(existing, [
      { kind: "photo" },
      { kind: "certificate", title: " iti WELDER " },
      { kind: "certificate", title: "Trade test" },
      { kind: "certificate", title: "trade test" },
      { kind: "passport_last_page", title: "" },
    ]);
    expect(plan.add).toEqual([
      { kind: "certificate", title: "Trade test" },
      { kind: "passport_last_page", title: null },
    ]);
    expect(plan.reopen).toEqual([itemKey({ kind: "certificate", title: "ITI welder" })]);
  });

  it("counts items and knows when a request is complete", () => {
    const items = [{ status: "needed" as const }, { status: "ask_again" as const }, { status: "uploaded" as const }, { status: "accepted" as const }, { status: "not_needed" as const }];
    expect(itemCounts(items)).toEqual({ total: 5, toSend: 2, waitingReview: 1, accepted: 1, notNeeded: 1 });
    expect(isComplete(items)).toBe(false);
    expect(isComplete([{ status: "accepted" }, { status: "not_needed" }])).toBe(true);
    expect(isComplete([{ status: "not_needed" }])).toBe(true);
    expect(isComplete([])).toBe(false);
    expect(canUploadItem("needed")).toBe(true);
    expect(canUploadItem("ask_again")).toBe(true);
    expect(canUploadItem("uploaded")).toBe(true);
    expect(canUploadItem("accepted")).toBe(false);
    expect(canUploadItem("not_needed")).toBe(false);
  });

  it("works out the state and whether the link works", () => {
    const future = new Date(NOW.getTime() + H);
    const past = new Date(NOW.getTime() - 1);
    expect(requestState({ status: "open", expiresAt: future }, NOW)).toBe("open");
    expect(requestState({ status: "open", expiresAt: NOW }, NOW)).toBe("expired");
    expect(requestState({ status: "open", expiresAt: past }, NOW)).toBe("expired");
    for (const status of ["completed", "expired", "stopped"] as const) {
      expect(requestState({ status, expiresAt: future }, NOW)).toBe(status);
      expect(isLinkUsable({ status, expiresAt: future }, NOW)).toBe(false);
    }
    expect(isLinkUsable({ status: "open", expiresAt: future }, NOW)).toBe(true);
    expect(isLinkUsable({ status: "open", expiresAt: past }, NOW)).toBe(false);
    expect(linkExpiry(NOW, 14).getTime() - NOW.getTime()).toBe(14 * D);
  });

  it("chooses the WhatsApp text", () => {
    expect(nextWhatsappKind({ sentCount: 0, firstSentAt: null }, [{ status: "ask_again" }])).toBe("first");
    expect(nextWhatsappKind({ sentCount: 1, firstSentAt: NOW }, [{ status: "ask_again" }, { status: "needed" }])).toBe("again");
    expect(nextWhatsappKind({ sentCount: 1, firstSentAt: NOW }, [{ status: "needed" }])).toBe("reminder");
  });

  it("knows when a reminder is due", () => {
    const settings = { reminderDays: 3, maxReminders: 2 };
    const base = {
      status: "open" as const,
      expiresAt: new Date(NOW.getTime() + 5 * D),
      reminderCount: 0,
      lastReminderAt: null,
      lastSentAt: null,
      lastUploadAt: null,
      createdAt: new Date(NOW.getTime() - 3 * D),
    };
    const needed = [{ status: "needed" as const }];
    expect(reminderDue(base, needed, settings, NOW)).toBe(true);
    expect(reminderDue({ ...base, createdAt: new Date(NOW.getTime() - 3 * D + 1) }, needed, settings, NOW)).toBe(false);
    expect(reminderDue({ ...base, lastSentAt: new Date(NOW.getTime() - D) }, needed, settings, NOW)).toBe(false);
    // The quiet period starts at the LATEST activity: a WhatsApp send after a reminder, or an upload, starts it again.
    expect(reminderDue({ ...base, lastReminderAt: new Date(NOW.getTime() - 4 * D), lastSentAt: NOW }, needed, settings, NOW)).toBe(false);
    expect(reminderDue({ ...base, lastReminderAt: new Date(NOW.getTime() - 4 * D), lastSentAt: new Date(NOW.getTime() - 5 * D) }, needed, settings, NOW)).toBe(true);
    expect(reminderDue({ ...base, lastUploadAt: new Date(NOW.getTime() - D) }, needed, settings, NOW)).toBe(false);
    expect(reminderDue({ ...base, lastUploadAt: new Date(NOW.getTime() - 3 * D) }, needed, settings, NOW)).toBe(true);
    expect(lastActivityAt({ ...base, lastSentAt: new Date(NOW.getTime() - 2 * D), lastReminderAt: new Date(NOW.getTime() - D) })).toEqual(new Date(NOW.getTime() - D));
    expect(lastActivityAt(base)).toEqual(base.createdAt);
    expect(reminderDue({ ...base, reminderCount: 2 }, needed, settings, NOW)).toBe(false);
    expect(reminderDue(base, needed, { reminderDays: 3, maxReminders: 0 }, NOW)).toBe(false);
    expect(reminderDue(base, [{ status: "uploaded" }], settings, NOW)).toBe(false);
    expect(reminderDue({ ...base, expiresAt: new Date(NOW.getTime() + 12 * H) }, needed, settings, NOW)).toBe(false);
    expect(reminderDue({ ...base, expiresAt: new Date(NOW.getTime() + 13 * H) }, needed, settings, NOW)).toBe(true);
    expect(reminderDue({ ...base, status: "stopped" }, needed, settings, NOW)).toBe(false);
  });

  it("records an open at most hourly and reads first names", () => {
    expect(shouldRecordOpen(null, NOW)).toBe(true);
    expect(shouldRecordOpen(new Date(NOW.getTime() - 59 * 60 * 1000), NOW)).toBe(false);
    expect(shouldRecordOpen(new Date(NOW.getTime() - H), NOW)).toBe(true);
    expect(firstNameOf("  Ravi  Kumar ")).toBe("Ravi");
    expect(firstNameOf(null)).toBe("");
  });
});
