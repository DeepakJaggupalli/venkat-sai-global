import { describe, expect, it } from "vitest";

import {
  WHATSAPP_BATCH_SOURCES,
  WHATSAPP_BATCH_STATUSES,
  WHATSAPP_BUILT_IN_TEMPLATES,
  WHATSAPP_EXCLUSION_REASONS,
  WHATSAPP_LANGUAGES,
  WHATSAPP_OPT_OUT_REASONS,
  WHATSAPP_OPT_OUT_SCOPES,
  WHATSAPP_RECIPIENT_STATUSES,
  WHATSAPP_SKIP_REASONS,
  WHATSAPP_TEMPLATE_PURPOSES,
} from "@/db/schema/whatsapp-messages";

import {
  BATCH_PLACEHOLDERS,
  BATCH_STATUS_VALUES,
  batchValuesUsed,
  BUILT_IN_KEYS,
  BUILT_IN_META,
  clampSetting,
  dateText,
  defaultBatchTitle,
  defaultStopScope,
  excludedText,
  exclusionFor,
  EXCLUSION_VALUES,
  firstNameOf,
  fromToSearch,
  hasUnbalancedBraces,
  LANGUAGE_VALUES,
  newBatchHref,
  officeDayStart,
  officeShortDay,
  OPT_OUT_REASON_VALUES,
  OPT_OUT_SCOPE_VALUES,
  parseFromKey,
  parsePersonKey,
  parseTemplateRef,
  personKey,
  PLACEHOLDER_KEYS,
  placeholdersIn,
  progressPercent,
  progressText,
  PURPOSE_VALUES,
  RECIPIENT_STATUS_LABELS,
  renderMessage,
  RENDERED_MAX,
  SETTING_BOUNDS,
  SKIP_REASON_VALUES,
  SOURCE_VALUES,
  sourceIdOf,
  templatePath,
  templateRefOf,
  timeText,
  TITLE_MAX,
  unknownPlaceholders,
  type PersonFlags,
} from "./rules";

const ID = "0b7c6f9e-3d7a-4f7b-9a1e-2f4c5d6e7f80";
const ID2 = "1c8d7a0f-4e8b-4a8c-8b2f-3a5d6e7f8091";

const sorted = (values: readonly string[]) => [...values].sort();

const flags = (over: Partial<PersonFlags> = {}): PersonFlags => ({ noPhone: false, duplicate: false, optOut: null, minor: false, recentRefs: [], ...over });

describe("label maps", () => {
  it("cover every schema enum value exactly", () => {
    expect(sorted(BUILT_IN_KEYS)).toEqual(sorted(WHATSAPP_BUILT_IN_TEMPLATES));
    expect(sorted(PURPOSE_VALUES)).toEqual(sorted(WHATSAPP_TEMPLATE_PURPOSES));
    expect(sorted(LANGUAGE_VALUES)).toEqual(sorted(WHATSAPP_LANGUAGES));
    expect(sorted(SOURCE_VALUES)).toEqual(sorted(WHATSAPP_BATCH_SOURCES));
    expect(sorted(BATCH_STATUS_VALUES)).toEqual(sorted(WHATSAPP_BATCH_STATUSES));
    expect(sorted(EXCLUSION_VALUES)).toEqual(sorted(WHATSAPP_EXCLUSION_REASONS));
    expect(sorted(Object.keys(RECIPIENT_STATUS_LABELS))).toEqual(sorted(WHATSAPP_RECIPIENT_STATUSES));
    expect(sorted(SKIP_REASON_VALUES)).toEqual(sorted(WHATSAPP_SKIP_REASONS));
    expect(sorted(OPT_OUT_SCOPE_VALUES)).toEqual(sorted(WHATSAPP_OPT_OUT_SCOPES));
    expect(sorted(OPT_OUT_REASON_VALUES)).toEqual(sorted(WHATSAPP_OPT_OUT_REASONS));
  });

  it("gives job_alert the job_alert purpose and every other standard template the update purpose", () => {
    for (const key of BUILT_IN_KEYS) expect(BUILT_IN_META[key].purpose, key).toBe(key === "job_alert" ? "job_alert" : "update");
  });
});

describe("settings", () => {
  it("clamps to the bounds and falls back to the default", () => {
    expect(clampSetting(undefined, SETTING_BOUNDS.maxRecipients)).toBe(100);
    expect(clampSetting("abc", SETTING_BOUNDS.maxRecipients)).toBe(100);
    expect(clampSetting(500, SETTING_BOUNDS.maxRecipients)).toBe(200);
    expect(clampSetting(0, SETTING_BOUNDS.maxRecipients)).toBe(1);
    expect(clampSetting("7.9", SETTING_BOUNDS.repeatGapDays)).toBe(7);
    expect(clampSetting(0, SETTING_BOUNDS.repeatGapDays)).toBe(0);
    expect(clampSetting(10, SETTING_BOUNDS.keepDays)).toBe(90);
  });
});

describe("placeholders", () => {
  it("lists, checks and finds batch values", () => {
    expect(placeholdersIn("Hi {name}, {job} {name}")).toEqual(["name", "job"]);
    expect(unknownPlaceholders("Pay {salary} to { name }")).toEqual(["salary", " name "]);
    expect(unknownPlaceholders("Hello {name} {office_phone}")).toEqual([]);
    expect(batchValuesUsed("{note} {job} {name} {date}")).toEqual(["job", "date", "note"]);
    expect(BATCH_PLACEHOLDERS.every((k) => PLACEHOLDER_KEYS.includes(k))).toBe(true);
  });

  it("finds unbalanced braces", () => {
    expect(hasUnbalancedBraces("Hello {name}")).toBe(false);
    expect(hasUnbalancedBraces("Hello {name")).toBe(true);
    expect(hasUnbalancedBraces("Hello name}")).toBe(true);
    expect(hasUnbalancedBraces("{{name}}")).toBe(true);
    expect(hasUnbalancedBraces("{na\nme}")).toBe(true);
  });
});

describe("renderMessage", () => {
  const body = "Hello {name}, about {job}.\nYour reference: {ref}\n\n\nUpload: {upload_link}\nCall {office_phone}";

  it("fills values and leaves out lines whose placeholder has no value", () => {
    const text = renderMessage({ body, values: { job: "Welder" }, person: { name: "Ravi" }, fixed: { office_phone: "+91 90000 00000" }, stopLine: null });
    expect(text).toBe("Hello Ravi, about Welder.\n\nCall +91 90000 00000");
    expect(text).not.toContain("{");
  });

  it("leaves out a line with an unknown placeholder and treats blank values as missing", () => {
    expect(renderMessage({ body: "A\nPay {salary}\nB {ref}", values: {}, person: { ref: "  " }, fixed: {}, stopLine: null })).toBe("A");
  });

  it("adds the STOP line after a blank line and caps the length", () => {
    expect(renderMessage({ body: "Hi {name}", values: {}, person: { name: "Ravi" }, fixed: {}, stopLine: "Reply STOP." })).toBe("Hi Ravi\n\nReply STOP.");
    const long = renderMessage({ body: "x".repeat(5000), values: {}, person: {}, fixed: {}, stopLine: "Reply STOP." });
    expect(long.length).toBeLessThanOrEqual(RENDERED_MAX);
    expect(long.endsWith("…\n\nReply STOP.")).toBe(true);
  });

  it("unifies line breaks in the body and in values", () => {
    expect(renderMessage({ body: "A\r\n{note}", values: { note: "one\r\ntwo" }, person: {}, fixed: {}, stopLine: null })).toBe("A\none\ntwo");
  });
});

describe("names and references", () => {
  it("uses the first name and skips initials", () => {
    expect(firstNameOf("K. Ravi Kumar")).toBe("Ravi");
    expect(firstNameOf("Suresh")).toBe("Suresh");
  });

  it("round-trips person keys and template refs", () => {
    expect(parsePersonKey(personKey("cv", ID))).toEqual({ kind: "cv", id: ID });
    expect(parsePersonKey(`profile:${ID.toUpperCase()}`)).toEqual({ kind: "profile", id: ID });
    expect(parsePersonKey("user:" + ID)).toBeNull();
    expect(parsePersonKey(`cv:${ID}:x`)).toBeNull();
    expect(parseTemplateRef("job_alert")).toEqual({ builtInKey: "job_alert" });
    expect(parseTemplateRef(`own:${ID}`)).toEqual({ templateId: ID });
    expect(parseTemplateRef(ID)).toBeNull();
    expect(parseTemplateRef("own:nope")).toBeNull();
    expect(templateRefOf({ builtInKey: null, templateId: ID })).toBe(`own:${ID}`);
    expect(templateRefOf({ builtInKey: "ticket_ready", templateId: null })).toBe("ticket_ready");
    expect(templateRefOf({ builtInKey: null, templateId: null })).toBeNull();
    expect(templatePath(`own:${ID}`)).toBe(`/admin/whatsapp/templates/${ID}`);
    expect(templatePath("job_alert")).toBe("/admin/whatsapp/templates/job_alert");
  });
});

describe("exclusionFor", () => {
  const update = { ref: "interview_invite", purpose: "update" as const };
  const alert = { ref: "job_alert", purpose: "job_alert" as const };

  it("keeps people who can get the template", () => {
    expect(exclusionFor(flags(), update)).toBeNull();
    expect(exclusionFor(flags({ optOut: "job_alerts", minor: true }), update)).toBeNull();
  });

  it("applies job-alert-only rules to job alerts", () => {
    expect(exclusionFor(flags({ optOut: "job_alerts" }), alert)).toBe("opted_out");
    expect(exclusionFor(flags({ minor: true }), alert)).toBe("minor");
  });

  it("uses the documented order", () => {
    expect(exclusionFor(flags({ noPhone: true, optOut: "all", duplicate: true }), update)).toBe("no_phone");
    expect(exclusionFor(flags({ optOut: "all", duplicate: true }), update)).toBe("opted_out");
    expect(exclusionFor(flags({ minor: true, duplicate: true }), alert)).toBe("minor");
    expect(exclusionFor(flags({ duplicate: true, recentRefs: ["interview_invite"] }), update)).toBe("duplicate");
    expect(exclusionFor(flags({ recentRefs: ["interview_invite"] }), update)).toBe("recently_sent");
    expect(exclusionFor(flags({ recentRefs: ["job_alert"] }), update)).toBeNull();
  });

  it("defaults a STOP reply to everything for updates and job alerts for job alerts", () => {
    expect(defaultStopScope("update")).toBe("all");
    expect(defaultStopScope("job_alert")).toBe("job_alerts");
  });
});

describe("dates, titles and progress", () => {
  it("writes dates and times with Latin digits in every language", () => {
    for (const language of LANGUAGE_VALUES) {
      expect(dateText("2026-12-12", language), language).toMatch(/12/);
      expect(dateText("2026-12-12", language), language).toMatch(/2026/);
      expect(timeText("09:30", language), language).toMatch(/9:30/);
    }
    expect(dateText("2026-12-12", "en")).toMatch(/Saturday/);
    expect(dateText("12/12/2026", "en")).toBe("");
    expect(timeText("25:00", "en")).toBe("");
  });

  it("finds the start of the office day in India time", () => {
    // 20:00 UTC on 11 Dec is 01:30 on 12 Dec in India: the office day started at 18:30 UTC on 11 Dec.
    expect(officeDayStart(new Date("2026-12-11T20:00:00.000Z")).toISOString()).toBe("2026-12-11T18:30:00.000Z");
    expect(officeDayStart(new Date("2026-12-11T10:00:00.000Z")).toISOString()).toBe("2026-12-10T18:30:00.000Z");
    expect(officeShortDay(new Date("2026-12-11T20:00:00.000Z"))).toMatch(/12 Dec/);
  });

  it("builds the default title within the limit", () => {
    expect(defaultBatchTitle("Job alert", "REQ-000123", "12 Dec")).toBe("Job alert · REQ-000123 · 12 Dec");
    expect(defaultBatchTitle("Job alert", " ", "12 Dec")).toBe("Job alert · 12 Dec");
    expect(defaultBatchTitle("x".repeat(200), "a", "b").length).toBe(TITLE_MAX);
  });

  it("describes progress and exclusions", () => {
    const counts = { toSend: 7, sent: 2, skipped: 1, opened: 3 };
    expect(progressText(counts)).toBe("3 of 10 done (sent 2, skipped 1)");
    expect(progressPercent(counts)).toBe(30);
    expect(progressPercent({ toSend: 0, sent: 0, skipped: 0, opened: 0 })).toBe(0);
    expect(excludedText({ opted_out: 2, duplicate: 0, minor: 1 })).toBe("Opted out: 2 · Under 18: no job alerts: 1");
    expect(excludedText({})).toBe("");
  });
});

describe("where a batch comes from", () => {
  it("builds ?from= links for every kind", () => {
    expect(newBatchHref({ kind: "requirement", id: ID })).toBe(`/admin/whatsapp/new?from=requirement%3A${ID}`);
    expect(fromToSearch({ kind: "shortlist", id: ID, decision: "interview" })).toEqual([
      ["from", `shortlist:${ID}`],
      ["decision", "interview"],
    ]);
    expect(fromToSearch({ kind: "slot", id: ID, all: true })).toEqual([
      ["from", `slot:${ID}`],
      ["all", "1"],
    ]);
    expect(fromToSearch({ kind: "returning", country: "AE" })).toEqual([
      ["from", "returning"],
      ["country", "AE"],
    ]);
    expect(fromToSearch({ kind: "cv_filter", filters: { status: "received", q: "welder" } })).toEqual([
      ["from", "cv_filter"],
      ["q", "welder"],
      ["status", "received"],
    ]);
  });

  it("parses from keys and refuses anything else", () => {
    expect(parseFromKey(`batch:${ID2.toUpperCase()}`)).toEqual({ kind: "batch", id: ID2 });
    expect(parseFromKey("returning")).toEqual({ kind: "returning", id: null });
    expect(parseFromKey("cv_filter")).toEqual({ kind: "cv_filter", id: null });
    expect(parseFromKey(`returning:${ID}`)).toBeNull();
    expect(parseFromKey(`user:${ID}`)).toBeNull();
    expect(parseFromKey("requirement:abc")).toBeNull();
    expect(parseFromKey(undefined)).toBeNull();
  });

  it("stores the id only for sources that have one", () => {
    expect(sourceIdOf({ kind: "cv", id: ID })).toBe(ID);
    expect(sourceIdOf({ kind: "returning" })).toBeNull();
    expect(sourceIdOf({ kind: "cv_filter", filters: { q: "a" } })).toBeNull();
  });
});
