import { describe, expect, it } from "vitest";

import { FEATURES, type FeatureKey } from "@/config/features";
import { PLATFORM_PERMISSIONS, type PlatformPermission } from "@/config/permissions";
import { formatMoney } from "@/lib/format";

import { buildSection, changeLabel, changeText, mergeCurrencyRows, metricPermissions, moneyChangeLabel, moneyChangeText, SECTION_DEFS, visibleSections } from "./sections";

const permissionKeys = new Set<string>(PLATFORM_PERMISSIONS.map((p) => p.key));
const all = () => true;
/** 30 Nov to 6 Dec 2026 (toDay is the first day after it). */
const PERIOD = { startDay: "2026-11-30", toDay: "2026-12-07" };

describe("SECTION_DEFS", () => {
  const metrics = SECTION_DEFS.flatMap((s) => s.metrics.map((m) => ({ section: s, metric: m })));

  it("has unique section and metric keys", () => {
    expect(new Set(SECTION_DEFS.map((s) => s.key)).size).toBe(SECTION_DEFS.length);
    expect(new Set(metrics.map((m) => m.metric.key)).size).toBe(metrics.length);
  });

  it("links every figure to an admin list without personal data", () => {
    for (const { metric } of metrics) {
      for (const href of [metric.href(PERIOD), metric.href(PERIOD, "AED")]) {
        expect(href.startsWith("/admin/")).toBe(true);
        expect(href).not.toMatch(/[?&](q|name|phone|email|id)=/);
      }
    }
  });

  it("uses only real feature switches and permissions, and every figure needs a permission", () => {
    for (const { section, metric } of metrics) {
      if (metric.feature) expect(Object.keys(FEATURES)).toContain(metric.feature);
      const permissions = metricPermissions(section, metric);
      expect(permissions.length).toBeGreaterThan(0);
      for (const permission of permissions) expect(permissionKeys.has(permission)).toBe(true);
    }
    for (const section of SECTION_DEFS) if (section.feature) expect(Object.keys(FEATURES)).toContain(section.feature);
  });

  it("links trade test figures to the period's days and the overdue figure to overdue invoices", () => {
    const tests = SECTION_DEFS.find((s) => s.key === "tests")!;
    expect(tests.metrics.find((m) => m.key === "tests.passed")!.href(PERIOD)).toBe("/admin/assessments?status=completed&from=2026-11-30&to=2026-12-06");
    const money = SECTION_DEFS.find((s) => s.key === "money")!;
    expect(money.metrics.find((m) => m.key === "inv.overdue_now")!.href(PERIOD, "AED")).toBe("/admin/commercial/invoices?status=overdue&currency=AED");
  });

  it("keeps the two departure lines as separate figures", () => {
    const travel = SECTION_DEFS.find((s) => s.key === "travel")!;
    expect(travel.metrics.map((m) => m.key)).toEqual(expect.arrayContaining(["cvs.departed", "portal.departed"]));
  });
});

describe("visibleSections", () => {
  it("shows everything to a viewer with every permission and feature", () => {
    expect(visibleSections(SECTION_DEFS, all, all).map((s) => s.key)).toEqual(SECTION_DEFS.map((s) => s.key));
  });

  it("drops figures by permission and empty sections", () => {
    const has = (p: PlatformPermission) => p === "candidates.view";
    const keys = visibleSections(SECTION_DEFS, has, all).map((s) => s.key);
    expect(keys).toEqual(["cvs", "interviews", "travel"]);
    const interviews = visibleSections(SECTION_DEFS, has, all).find((s) => s.key === "interviews")!;
    expect(interviews.metrics.map((m) => m.key)).toEqual(["cvs.selected"]);
    expect(keys).not.toContain("money");
  });

  it("drops figures and whole sections whose feature is off", () => {
    const off = new Set<FeatureKey>(["ops.salary_checks", "ops.whatsapp_batches"]);
    const sections = visibleSections(SECTION_DEFS, all, (f) => !off.has(f));
    expect(sections.map((s) => s.key)).not.toContain("whatsapp");
    const welfare = sections.find((s) => s.key === "welfare")!;
    expect(welfare.metrics.some((m) => m.key.startsWith("salary."))).toBe(false);
    expect(welfare.metrics.some((m) => m.key === "help.opened")).toBe(true);
  });

  it("needs both the section's and the figure's permission when both are set", () => {
    const whatsapp = (granted: PlatformPermission[]) => visibleSections(SECTION_DEFS, (p) => granted.includes(p), all).find((s) => s.key === "whatsapp");
    expect(whatsapp(["candidates.manage"])).toBeUndefined();
    expect(whatsapp(["candidates.view"])).toBeUndefined();
    expect(whatsapp(["candidates.manage", "candidates.view"])!.metrics.map((m) => m.key)).toEqual(["wa.batches", "wa.sent"]);
  });

  it("gates the score sheet, document request, story and staff task figures on their own switches and lists", () => {
    const keys = (granted: PlatformPermission[] | "all", off: FeatureKey[] = []) =>
      visibleSections(SECTION_DEFS, granted === "all" ? all : (p) => granted.includes(p), (f) => !off.includes(f)).map((s) => s.key);
    expect(keys("all")).toEqual(expect.arrayContaining(["scores", "documents", "stories", "tasks"]));
    expect(keys("all", ["ops.interview_scores"])).not.toContain("scores");
    expect(keys("all", ["ops.interview_days"])).not.toContain("scores");
    expect(keys("all", ["ops.document_requests"])).not.toContain("documents");
    expect(keys("all", ["site.worker_stories"])).not.toContain("stories");
    expect(keys("all", ["ops.staff_tasks"])).not.toContain("tasks");
    expect(keys(["candidates.manage"])).not.toContain("documents");
    expect(keys(["candidates.view", "candidates.manage"])).toEqual(expect.arrayContaining(["documents", "stories"]));
    expect(keys(["candidates.view", "candidates.manage"])).not.toContain("tasks");
    expect(keys(["tasks.team"])).toEqual(["tasks"]);
  });
});

describe("changes", () => {
  it("writes the difference without percentages", () => {
    expect(changeText(5, 2)).toBe("+3");
    expect(changeText(1, 3)).toBe("-2");
    expect(changeText(4, 4)).toBe("Same");
    expect(changeLabel(5, 2, "the week before")).toBe("3 more than the week before");
    expect(changeLabel(1, 3, "October 2026")).toBe("2 fewer than October 2026");
    expect(changeLabel(0, 0, "the week before")).toBe("Same as the week before");
  });

  it("writes money changes with their own currency", () => {
    expect(moneyChangeText(350000, 100000, "AED", formatMoney)).toMatch(/^\+.*2,500\.00/);
    expect(moneyChangeText(100, 100, "INR", formatMoney)).toBe("Same");
    expect(moneyChangeLabel(0, 1000, "INR", "the week before", (a, c) => `${c} ${a}`)).toBe("INR 1000 less than the week before");
  });
});

describe("mergeCurrencyRows", () => {
  it("never adds AED to INR and keeps a currency seen only in the period before", () => {
    const rows = mergeCurrencyRows(
      [
        { currency: "INR", count: 2, amountMinor: 5000 },
        { currency: "AED", count: 1, amountMinor: 700 },
      ],
      [{ currency: "SAR", count: 1, amountMinor: 900 }],
      (c) => `/admin/commercial/invoices?currency=${c}`,
    );
    expect(rows.map((r) => r.currency)).toEqual(["AED", "INR", "SAR"]);
    expect(rows.find((r) => r.currency === "INR")!.current.amountMinor).toBe(5000);
    expect(rows.find((r) => r.currency === "AED")!.current.amountMinor).toBe(700);
    expect(rows.find((r) => r.currency === "SAR")).toMatchObject({ current: { count: 0, amountMinor: 0 }, previous: { count: 1, amountMinor: 900 } });
    expect(rows[0]!.href).toBe("/admin/commercial/invoices?currency=AED");
  });

  it("has no comparison for figures of now, and no links when not allowed", () => {
    const rows = mergeCurrencyRows([{ currency: "INR", count: 1, amountMinor: 10 }], null, null);
    expect(rows).toEqual([{ currency: "INR", current: { count: 1, amountMinor: 10 }, previous: null, href: null }]);
  });
});

describe("buildSection", () => {
  it("fills missing figures with zero and links only allowed figures", () => {
    const def = SECTION_DEFS.find((s) => s.key === "travel")!;
    const section = buildSection(def, PERIOD, { counts: new Map([["cvs.departed", { current: 3, previous: 1 }]]), money: new Map() }, (m) => m.key !== "portal.departed");
    expect(section.metrics.find((m) => m.key === "cvs.departed")).toMatchObject({ kind: "count", current: 3, previous: 1, href: "/admin/cv-submissions?status=departed" });
    expect(section.metrics.find((m) => m.key === "portal.departed")).toMatchObject({ current: 0, previous: 0, href: null });
    expect(section.metrics.find((m) => m.key === "abroad.now")).toMatchObject({ kind: "now", current: 0 });
  });
});
