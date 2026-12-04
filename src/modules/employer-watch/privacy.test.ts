/**
 * The watch list is internal to the Command Centre. No public, sign-in, worker, employer, partner or API file may
 * import it or name its audit actions (so no employer-facing timeline allow-list can ever include them).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const APP = path.join(process.cwd(), "src", "app");
const OUTSIDE_ADMIN = ["(public)", "(auth)", "account", "talent", "employer", "recruiter", "institution", "api"];
const FORBIDDEN = ["@/modules/employer-watch", "@/components/admin/employer-watch", "employer_watch"];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx)$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

describe("employer watch list privacy", () => {
  it("is never imported or named outside the Command Centre", () => {
    const files = OUTSIDE_ADMIN.flatMap((dir) => sourceFiles(path.join(APP, dir)));
    expect(files.length).toBeGreaterThan(50);
    const leaks = files.flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return FORBIDDEN.filter((needle) => text.includes(needle)).map((needle) => `${path.relative(APP, file)}: ${needle}`);
    });
    expect(leaks).toEqual([]);
  });
});
