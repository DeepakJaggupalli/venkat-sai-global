import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { translate } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import type { SessionUser } from "@/modules/identity/session";

import { PartnerSafetyCardView, PartnerSafetyHomeCard, type PartnerSafetyLabels } from "./partner-safety-card";

const mocks = vi.hoisted(() => ({ featureOff: vi.fn(), listReporterPartners: vi.fn(), warn: vi.fn() }));

vi.mock("@/modules/settings/feature-gate", () => ({ featureOff: mocks.featureOff }));
vi.mock("@/modules/partner-trust/queries", () => ({ listReporterPartners: mocks.listReporterPartners }));
vi.mock("@/lib/logger", () => ({ logger: { warn: mocks.warn, info: vi.fn(), error: vi.fn() } }));
vi.mock("@/i18n/server", () => ({
  getT: async (ns: "staff-check") => (key: string, vars?: Record<string, string | number>) => translate(MESSAGES.te[ns], MESSAGES.en[ns], key, vars, "te"),
  getLocale: async () => "te",
}));

const labels: PartnerSafetyLabels = { title: "Our partners must never ask you for money", body: "Sri Sai Manpower sent your profile.", report: "A partner asked me for money", check: "Check an agent's number" };
const partners = [
  { organizationId: "o1", name: "Sri Sai Manpower" },
  { organizationId: "o2", name: "Coastal Agencies" },
];

describe("PartnerSafetyCardView", () => {
  it("renders the copy and links that keep the language and choose the partner report kind", () => {
    const html = renderToStaticMarkup(<PartnerSafetyCardView partners={partners} labels={labels} locale="hi" />);
    expect(html).toContain('data-testid="partner-safety-card"');
    expect(html).toContain("Sri Sai Manpower sent your profile.");
    expect(html).toContain('href="/verify-staff?lang=hi&amp;about=partner#report"');
    expect(html).toContain('href="/verify-staff?lang=hi#check"');
    expect(html).toContain("A partner asked me for money");
  });

  it("renders nothing without partners", () => {
    expect(renderToStaticMarkup(<PartnerSafetyCardView partners={[]} labels={labels} locale="en" />)).toBe("");
  });
});

describe("PartnerSafetyHomeCard", () => {
  const user = { id: "u1" } as SessionUser;
  const render = async () => {
    const node = await PartnerSafetyHomeCard({ user });
    return node ? renderToStaticMarkup(node) : "";
  };

  beforeEach(() => {
    mocks.featureOff.mockReset().mockResolvedValue(false);
    mocks.listReporterPartners.mockReset().mockResolvedValue(partners);
    mocks.warn.mockReset();
  });

  it("names every partner in the worker's language", async () => {
    const html = await render();
    expect(mocks.listReporterPartners).toHaveBeenCalledWith(user);
    expect(html).toContain(MESSAGES.te["staff-check"]["partner.card.title"]);
    expect(html).toContain("Sri Sai Manpower, Coastal Agencies");
    expect(html).toContain("lang=te&amp;about=partner#report");
  });

  it("renders nothing while either switch is off, without loading partners", async () => {
    mocks.featureOff.mockResolvedValue(true);
    expect(await render()).toBe("");
    expect(mocks.featureOff).toHaveBeenCalledWith("ops.partner_trust", "site.staff_check");
    expect(mocks.listReporterPartners).not.toHaveBeenCalled();
  });

  it("renders nothing for a worker no partner submitted", async () => {
    mocks.listReporterPartners.mockResolvedValue([]);
    expect(await render()).toBe("");
  });

  it("renders nothing and logs only the error name when loading fails", async () => {
    mocks.listReporterPartners.mockRejectedValue(new TypeError("boom"));
    expect(await render()).toBe("");
    expect(mocks.warn).toHaveBeenCalledWith("Partner safety home card failed", { errorName: "TypeError" });
  });
});
