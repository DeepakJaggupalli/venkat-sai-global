/**
 * Scorecards are internal to the Command Centre. No public, sign-in, worker, employer, partner or API file may import
 * them, and no notification, export or backup code may either (the signal is never sent or exported anywhere).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const SRC = path.join(process.cwd(), "src");
const OUTSIDE_ADMIN = ["(public)", "(auth)", "account", "talent", "employer", "recruiter", "institution", "api"].map((dir) => path.join(SRC, "app", dir));
const NO_SCORECARD_MODULES = ["notifications", "exports", "backup"].map((dir) => path.join(SRC, "modules", dir));
const FORBIDDEN = ["@/modules/employer-scorecard", "@/components/admin/employer-scorecard"];

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx)$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

describe("employer scorecard privacy", () => {
  it("is never imported outside the Command Centre, nor by notifications, exports or backups", () => {
    const files = [...OUTSIDE_ADMIN, ...NO_SCORECARD_MODULES].flatMap(sourceFiles);
    expect(files.length).toBeGreaterThan(50);
    const leaks = files.flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return FORBIDDEN.filter((needle) => text.includes(needle)).map((needle) => `${path.relative(SRC, file)}: ${needle}`);
    });
    expect(leaks).toEqual([]);
  });
});
