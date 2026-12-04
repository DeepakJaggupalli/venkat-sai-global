import { beforeEach, describe, expect, it, vi } from "vitest";

import type { StaffContext } from "@/modules/identity/authz";

// Server-only neighbours: permission checks, the switch, the database reads and the cards themselves.
vi.mock("@/modules/identity/authz", () => ({ staffCan: (ctx: StaffContext, permission: string) => ctx.permissions.has(permission) }));
vi.mock("@/modules/settings/feature-gate", () => ({ featureOn: vi.fn() }));
vi.mock("@/modules/requirement-costs/queries", () => ({ getRequirementMoney: vi.fn() }));
vi.mock("./requirement-money-cards", () => ({ RequirementMoneyCards: () => null }));

import { getRequirementMoney } from "@/modules/requirement-costs/queries";
import { featureOn } from "@/modules/settings/feature-gate";

import { RequirementMoneyCards } from "./requirement-money-cards";
import { RequirementMoneySection } from "./requirement-money-section";

const REQ = "55555555-5555-4555-8555-555555555555";

function staff(permissions: string[]): StaffContext {
  return { user: { id: "u1", timezone: null } as StaffContext["user"], roleKeys: [], permissions: new Set(permissions), isSuperAdmin: false };
}

describe("RequirementMoneySection", () => {
  beforeEach(() => {
    vi.mocked(featureOn).mockReset().mockResolvedValue(true);
    vi.mocked(getRequirementMoney).mockReset();
  });

  it("renders nothing and reads nothing without commercial.reports", async () => {
    const result = await RequirementMoneySection({ ctx: staff(["requirements.view", "commercial.payments"]), requirementId: REQ });
    expect(result).toBeNull();
    expect(featureOn).not.toHaveBeenCalled();
    expect(getRequirementMoney).not.toHaveBeenCalled();
  });

  it("renders nothing and reads nothing while the switch is off", async () => {
    vi.mocked(featureOn).mockResolvedValue(false);
    const result = await RequirementMoneySection({ ctx: staff(["commercial.reports"]), requirementId: REQ });
    expect(result).toBeNull();
    expect(featureOn).toHaveBeenCalledWith("commercial.requirement_costs");
    expect(getRequirementMoney).not.toHaveBeenCalled();
  });

  it("renders nothing for a requirement that does not exist", async () => {
    vi.mocked(getRequirementMoney).mockResolvedValue(null);
    expect(await RequirementMoneySection({ ctx: staff(["commercial.reports"]), requirementId: REQ })).toBeNull();
  });

  it("renders the cards for a reader when the switch is on", async () => {
    const money = { requirement: { id: REQ } } as Awaited<ReturnType<typeof getRequirementMoney>>;
    vi.mocked(getRequirementMoney).mockResolvedValue(money);
    const ctx = staff(["commercial.reports"]);
    const result = await RequirementMoneySection({ ctx, requirementId: REQ });
    expect(result).toMatchObject({ type: RequirementMoneyCards, props: { ctx, money } });
    expect(getRequirementMoney).toHaveBeenCalledWith(ctx, REQ);
  });
});
