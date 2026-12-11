import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CALENDAR_SOURCE_KEYS, CALENDAR_SOURCES, itemHref, type CalendarSourceDef } from "./rules";

/**
 * Each source shows its dates only to people who can open the page its items link to. This reads the requireStaff()
 * and requireFeature() calls of every layout.tsx on the way to that page and of the page itself (route groups folded
 * in, as src/config/portal-guides.test.ts does) and compares them with CALENDAR_SOURCES, so a page that tightens its
 * rule fails here until the calendar follows.
 */

const APP_DIR = path.join(process.cwd(), "src", "app");
const PAGE_PERMISSION_CONSTANTS: Record<string, string[]> = { BOOKINGS_PERMISSION: ["recruitment.assessments"] };
const ROUTE_GROUPS = ["(index)", "(dashboard)", "(home)"];
const ID = "0f9d6a3e-2c4b-4e1a-9b7d-5a6c8e2f1d30";

type PageRule = { permissions: string[]; mode: "all" | "any" };
type PageChecks = { rules: PageRule[]; features: string[]; page: string };

function readChecks(file: string, into: PageChecks): void {
  if (!existsSync(file)) return;
  const source = readFileSync(file, "utf8");
  for (const m of source.matchAll(/requireFeature\(\s*"([a-z_.]+)"/g)) into.features.push(m[1]!);
  // The call itself, not a mention in a comment.
  const call = /await requireStaff\(([^)]*)\)/.exec(source);
  if (!call) return;
  const arg = call[1]!.trim();
  const permissions = [...arg.matchAll(/"([a-z_]+\.[a-z_.]+)"/g)].map((x) => x[1]!);
  for (const [name, values] of Object.entries(PAGE_PERMISSION_CONSTANTS)) if (arg.includes(name)) permissions.push(...values);
  if (arg && !permissions.length) throw new Error(`${file}: requireStaff(${arg}) uses a value this test cannot read`);
  if (permissions.length) into.rules.push({ permissions, mode: permissions.length > 1 && /"any"$/.test(arg) ? "any" : "all" });
}

function pageChecks(route: string): PageChecks {
  const checks: PageChecks = { rules: [], features: [], page: "" };
  let dir = APP_DIR;
  const segments = route.split("/").filter(Boolean);
  for (const [i, segment] of segments.entries()) {
    dir = path.join(dir, segment);
    if (!existsSync(dir)) throw new Error(`${route}: no folder ${segment}`);
    readChecks(path.join(dir, "layout.tsx"), checks);
    if (i < segments.length - 1) continue;
    const group = ROUTE_GROUPS.find((g) => existsSync(path.join(dir, g, "page.tsx")));
    checks.page = existsSync(path.join(dir, "page.tsx")) ? path.join(dir, "page.tsx") : group ? path.join(dir, group, "page.tsx") : "";
    if (!checks.page) throw new Error(`${route}: no page.tsx`);
    if (group && checks.page.includes(group)) readChecks(path.join(dir, group, "layout.tsx"), checks);
    readChecks(checks.page, checks);
  }
  return checks;
}

const normalise = (rule: PageRule): PageRule => ({ permissions: [...new Set(rule.permissions)].sort(), mode: rule.permissions.length > 1 ? rule.mode : "all" });
const declared = (def: CalendarSourceDef): PageRule[] => (def.permissions.length ? [normalise({ permissions: [...def.permissions], mode: def.mode })] : []);

describe("calendar sources follow the pages they link to", () => {
  it.each(CALENDAR_SOURCE_KEYS)("%s", (key) => {
    const def: CalendarSourceDef = CALENDAR_SOURCES[key];
    const checks = pageChecks(def.path);
    const found = checks.rules.map(normalise).filter((rule, i, all) => all.findIndex((r) => JSON.stringify(r) === JSON.stringify(rule)) === i);
    expect(found, `${key} → ${def.path}`).toEqual(declared(def));
    for (const feature of checks.features) expect(def.feature, `${key}: ${def.path} needs the ${feature} switch`).toBe(feature);
  });

  it("builds links that land on those pages with only the documented query keys", () => {
    for (const key of CALENDAR_SOURCE_KEYS) {
      const def: CalendarSourceDef = CALENDAR_SOURCES[key];
      const href = itemHref(key, { id: ID, collection: "events", query: { tab: "coming", q: "VSG-W-1", task: ID, other: "x" } });
      const [pathname, search = ""] = href.split("?") as [string, string | undefined];
      const pattern = new RegExp(`^${def.path.replace(/\[collection\]/, "events").replace(/\[(id|entryId)\]/, ID)}$`);
      expect(pathname, key).toMatch(pattern);
      expect([...new URLSearchParams(search).keys()], key).toEqual(def.query ?? []);
    }
  });
});
