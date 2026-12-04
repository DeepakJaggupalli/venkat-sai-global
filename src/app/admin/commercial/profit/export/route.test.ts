import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { StaffContext } from "@/modules/identity/authz";
import type { ProfitReport, RequirementProfitRow } from "@/modules/requirement-costs/types";

// Server-only neighbours: who is calling, the switch, the rate limit, the audit log and the database reads.
vi.mock("@/modules/identity/authz", () => ({
  getStaffContext: vi.fn(),
  staffCan: (ctx: StaffContext, permission: string | string[], mode: "all" | "any" = "all") => {
    const list = Array.isArray(permission) ? permission : [permission];
    return mode === "all" ? list.every((p) => ctx.permissions.has(p)) : list.some((p) => ctx.permissions.has(p));
  },
}));
vi.mock("@/modules/identity/staff-route", () => ({ STAFF_TWO_FACTOR_MESSAGE: "Set up two-factor authentication first.", staffTwoFactorMissing: vi.fn(async () => false) }));
vi.mock("@/modules/settings/feature-gate", () => ({ featureOff: vi.fn(async () => false) }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn(async () => ({ allowed: true })) }));
vi.mock("@/modules/audit", () => ({ audit: vi.fn() }));
vi.mock("@/modules/requirement-costs/access", () => ({ platformZone: () => "Asia/Kolkata" }));
vi.mock("@/modules/requirement-costs/queries", () => ({
  PROFIT_REPORT_ROW_LIMIT: 1000,
  COST_LINES_EXPORT_LIMIT: 10_000,
  getRequirementProfitReport: vi.fn(),
  getEmployerProfitReport: vi.fn(),
  listCostLinesForExport: vi.fn(),
}));

import { getStaffContext } from "@/modules/identity/authz";
import { cutNote } from "@/modules/requirement-costs/csv";
import { toProfitRow } from "@/modules/requirement-costs/profit";
import { getEmployerProfitReport, getRequirementProfitReport, listCostLinesForExport } from "@/modules/requirement-costs/queries";

import { GET } from "./route";

const staff = (permissions: string[]): StaffContext => ({ user: { id: "u1", timezone: null } as StaffContext["user"], roleKeys: [], permissions: new Set(permissions), isSuperAdmin: false });
const request = (query: string) => new NextRequest(`http://localhost/admin/commercial/profit/export?${query}`);

const report = (truncated: boolean): ProfitReport<RequirementProfitRow> => {
  const row = toProfitRow({ currency: "INR", revenueMinor: 0, costsMinor: 250_000, collectedMinor: 0, toCollectMinor: 0 });
  return {
    rows: [{ ...row, requirementId: "r1", code: "VSG-REQ-000045", title: "Welders", status: "sourcing", organizationId: "o1", employerName: "Gulf Builders" }],
    totals: [row],
    truncated,
  };
};

describe("GET /admin/commercial/profit/export", () => {
  beforeEach(() => {
    vi.mocked(getStaffContext).mockReset();
    vi.mocked(getRequirementProfitReport).mockReset().mockResolvedValue(report(false));
    vi.mocked(getEmployerProfitReport).mockReset();
    vi.mocked(listCostLinesForExport).mockReset();
  });

  it("refuses commercial.reports without the Revenue & billing area (the Analyst role), like the report page", async () => {
    vi.mocked(getStaffContext).mockResolvedValue(staff(["commercial.reports", "analytics.export"]));
    const response = await GET(request("view=costs"));
    expect(response.status).toBe(403);
    expect(listCostLinesForExport).not.toHaveBeenCalled();
  });

  it("refuses the area without commercial.reports", async () => {
    vi.mocked(getStaffContext).mockResolvedValue(staff(["commercial.view"]));
    expect((await GET(request("view=requirements"))).status).toBe(403);
    expect(getRequirementProfitReport).not.toHaveBeenCalled();
  });

  it("exports for commercial.reports inside the area, marked as not cut", async () => {
    vi.mocked(getStaffContext).mockResolvedValue(staff(["commercial.reports", "commercial.view"]));
    const response = await GET(request("view=requirements"));
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Export-Truncated")).toBe("0");
    const body = await response.text();
    expect(body).toContain("VSG-REQ-000045");
    expect(body).not.toContain("Cut at");
  });

  it("says so in the file and a header when the rows were cut at the limit", async () => {
    vi.mocked(getStaffContext).mockResolvedValue(staff(["commercial.reports", "partners.settlements"]));
    vi.mocked(getRequirementProfitReport).mockResolvedValue(report(true));
    const response = await GET(request("view=requirements"));
    expect(response.status).toBe(200);
    expect(response.headers.get("X-Export-Truncated")).toBe("1");
    expect((await response.text()).split("\r\n").at(-1)).toBe(`"${cutNote(1000)}",,,,,,,,,,,,`);
  });
});
