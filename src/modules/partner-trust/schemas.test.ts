import { describe, expect, it } from "vitest";

import { fraudReportSchema } from "@/modules/staff-check/schemas";

import { PARTNER_CONDUCT } from "./conduct";
import { acceptConductSchema, partnerCheckEntryFormSchema, referralFilterSchema } from "./schemas";

const ORG = "11111111-1111-4111-8111-111111111111";
const ENTRY = "22222222-2222-4222-8222-222222222222";

function issues(result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of result.error?.issues ?? []) (out[String(issue.path[0])] ??= []).push(issue.message);
  return out;
}

describe("partnerCheckEntryFormSchema", () => {
  const add = { organizationId: ORG, publicName: "Sri Sai Manpower", phones: "094942 63388", consentConfirmed: "on" };

  it("turns a new entry's textareas into canonical identifiers", () => {
    const parsed = partnerCheckEntryFormSchema.parse({ ...add, emails: "Agent@Example.com", partnerIds: "vsp-1001", publicArea: "Srikakulam" });
    expect(parsed).toEqual({
      id: undefined,
      organizationId: ORG,
      publicName: "Sri Sai Manpower",
      publicArea: "Srikakulam",
      identifiers: { phone: ["+919494263388"], email: ["agent@example.com"], partner_id: ["VSP1001"] },
    });
  });

  it("needs the partner and its agreement for a new entry only", () => {
    expect(issues(partnerCheckEntryFormSchema.safeParse({ ...add, organizationId: undefined, consentConfirmed: undefined }))).toEqual({
      organizationId: ["Choose the partner"],
      consentConfirmed: ["Confirm that the partner agreed to be listed"],
    });
    const edit = partnerCheckEntryFormSchema.parse({ id: ENTRY, publicName: "Sri Sai Manpower", partnerIds: "VSP1001" });
    expect(edit).toMatchObject({ id: ENTRY, publicArea: null, identifiers: { phone: [], email: [], partner_id: ["VSP1001"] } });
  });

  it("needs at least one valid contact", () => {
    expect(issues(partnerCheckEntryFormSchema.safeParse({ ...add, phones: "" }))).toEqual({ phones: ["Add at least one phone number, email address or partner ID"] });
    expect(issues(partnerCheckEntryFormSchema.safeParse({ ...add, emails: "not-an-email" }))).toEqual({ emails: ["Line 1: not a valid email address"] });
  });
});

describe("acceptConductSchema", () => {
  const valid = { version: PARTNER_CONDUCT.version, acceptedByName: "  Ravi Kumar ", confirm: "on" };

  it("accepts the current version with a name and a tick", () => {
    expect(acceptConductSchema.parse(valid)).toMatchObject({ version: PARTNER_CONDUCT.version, acceptedByName: "Ravi Kumar", confirm: true });
  });

  it("refuses an old version, a missing tick or a short name", () => {
    expect(issues(acceptConductSchema.safeParse({ ...valid, version: "2025.1" }))).toHaveProperty("version");
    expect(issues(acceptConductSchema.safeParse({ ...valid, confirm: undefined }))).toEqual({ confirm: ["Confirm that you have read the code of conduct and will follow it"] });
    expect(issues(acceptConductSchema.safeParse({ ...valid, acceptedByName: "R" }))).toHaveProperty("acceptedByName");
  });
});

describe("referralFilterSchema", () => {
  it("keeps a known outcome and drops anything else", () => {
    expect(referralFilterSchema.parse({ outcome: "departed" })).toEqual({ outcome: "departed" });
    expect(referralFilterSchema.parse({ outcome: "paid" })).toEqual({ outcome: undefined });
  });
});

describe("fraudReportSchema with a partner", () => {
  const base = { kind: "partner_asked_money", paidMoney: "yes", details: "The agent asked for 40,000 for the visa." };

  it("accepts the partner kind with or without a chosen partner, and only a uuid", () => {
    expect(fraudReportSchema.parse({ ...base, partnerOrganizationId: ORG })).toMatchObject({ kind: "partner_asked_money", partnerOrganizationId: ORG });
    expect(fraudReportSchema.parse(base).partnerOrganizationId).toBeUndefined();
    expect(fraudReportSchema.safeParse({ ...base, partnerOrganizationId: "partner-1" }).success).toBe(false);
  });
});
