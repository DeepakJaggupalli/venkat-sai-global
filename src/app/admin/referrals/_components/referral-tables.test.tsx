import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type { ReferredCvItem, ReferrerItem } from "@/modules/referrals/queries";
import type { NotCountedItem } from "@/modules/referrals/worker-queries";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/admin/referrals",
  useSearchParams: () => new URLSearchParams(),
}));
// Server Actions (database, session) are not called while rendering.
vi.mock("../actions", () => ({
  markReferralPaidAction: vi.fn(),
  undoReferralPayoutAction: vi.fn(),
  unlinkCvReferralAction: vi.fn(),
  setReferrerStatusAction: vi.fn(),
  linkCvToReferrerAction: vi.fn(),
}));

import { NotCountedTable } from "./not-counted-table";
import { ReferredTable } from "./referred-table";
import { ReferrersTable } from "./referrers-table";

const render = (ui: ReactElement) => renderToStaticMarkup(<TooltipProvider>{ui}</TooltipProvider>);
const CURRENCIES = [
  { value: "INR", label: "INR — Indian rupee" },
  { value: "AED", label: "AED — UAE dirham" },
];
const URL = "https://venkatsai.test/r/7KQ2MX";

function referred(overrides: Partial<ReferredCvItem> = {}, referrer: Partial<ReferredCvItem["referrer"]> = {}): ReferredCvItem {
  return {
    id: "6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f",
    code: "VSG-CV-000123",
    name: "Suresh Babu Naidu",
    tradeLabel: "Pipe fitter",
    status: "departed",
    createdAt: new Date("2026-10-01T05:00:00Z"),
    statusChangedAt: new Date("2026-11-01T05:00:00Z"),
    reward: "due",
    referrer: { id: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", name: "Ravi Kumar", code: "7KQ2MX", status: "active", phone: "+919876543210", phoneMasked: "+91 ******3210", url: URL, ...referrer },
    payout: null,
    selfReferral: false,
    ...overrides,
  };
}

const table = (items: ReferredCvItem[]) => render(<ReferredTable items={items} currencies={CURRENCIES} rewardText="" empty={<p>empty</p>} footer={null} />);

describe("Referred people table", () => {
  it("offers Mark paid and a WhatsApp message to the referrer's own number for a due reward", () => {
    const html = table([referred()]);
    expect(html).toContain('data-testid="referral-mark-paid"');
    expect(html).toContain("https://wa.me/919876543210?text=");
    expect(html).toContain(encodeURIComponent("Suresh N., who you referred"));
    expect(html).toContain("Remove referral");
    expect(html).not.toContain("Undo payment");
  });

  it("does not offer Mark paid while the referrer is blocked", () => {
    const html = table([referred({}, { status: "blocked" })]);
    expect(html).not.toContain('data-testid="referral-mark-paid"');
    expect(html).toContain("Referrer blocked: unblock to pay");
  });

  it("shows the payment with its currency and Undo payment once paid", () => {
    const html = table([referred({ reward: "paid", payout: { amountMinor: 15050, currency: "AED", paidAt: new Date("2026-11-10T06:00:00Z"), paidByName: "Office", note: "UPI 4521" } })]);
    expect(html).toMatch(/AED\s*150\.50/);
    expect(html).toContain("UPI 4521");
    expect(html).toContain("Undo payment");
    expect(html).not.toContain('data-testid="referral-mark-paid"');
  });

  it("masks the referrer's number without the contact permission and flags self-referrals", () => {
    const html = table([referred({ reward: "in_progress", status: "contacted", selfReferral: true }, { phone: null })]);
    expect(html).toContain("+91 ******3210");
    expect(html).not.toContain("9876543210?text");
    expect(html).not.toContain("WhatsApp referrer");
    expect(html).toContain("Same number as the referrer");
  });
});

function referrer(overrides: Partial<ReferrerItem> = {}): ReferrerItem {
  return {
    id: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    name: "Ravi Kumar",
    code: "7KQ2MX",
    url: URL,
    status: "active",
    source: "refer_page",
    phone: "+919876543210",
    phoneMasked: "+91 ******3210",
    createdAt: new Date("2026-09-01T05:00:00Z"),
    referredCount: 4,
    countedThisMonth: 2,
    placedCount: 3,
    dueCount: 1,
    paidCount: 2,
    paidTotals: [
      { currency: "AED", amountMinor: 15050 },
      { currency: "INR", amountMinor: 200000 },
    ],
    ...overrides,
  };
}

describe("Referrers table", () => {
  it("shows counts, paid totals per currency, WhatsApp with the link, and Block", () => {
    const html = render(<ReferrersTable items={[referrer()]} monthlyLimit={10} empty={<p>empty</p>} footer={null} />);
    expect(html).toMatch(/AED\s*150\.50/);
    expect(html).toMatch(/2,000\.00/);
    expect(html).toContain(encodeURIComponent(URL));
    expect(html).toContain('data-testid="referrer-block"');
    expect(html).not.toContain('data-testid="referrer-unblock"');
  });

  it("shows Unblock for a blocked referrer and an honest empty paid cell", () => {
    const html = render(<ReferrersTable items={[referrer({ status: "blocked", paidTotals: [], paidCount: 0, phone: null })]} monthlyLimit={10} empty={<p>empty</p>} footer={null} />);
    expect(html).toContain('data-testid="referrer-unblock"');
    expect(html).toContain("Nothing yet");
    expect(html).toContain("+91 ******3210");
    expect(html).not.toContain("https://wa.me/");
  });
});

describe("Referrers table: source and the monthly limit", () => {
  it("names where the link was made and shows this month against the limit", () => {
    const html = render(<ReferrersTable items={[referrer({ source: "people_portal", countedThisMonth: 3 })]} monthlyLimit={10} empty={<p>empty</p>} footer={null} />);
    expect(html).toContain("People Portal");
    expect(html).toContain("This month 3 / 10");
    expect(html).not.toContain("limit reached");
  });

  it("flags a referrer who reached the limit", () => {
    const html = render(<ReferrersTable items={[referrer({ source: "checkin_link", countedThisMonth: 10 })]} monthlyLimit={10} empty={<p>empty</p>} footer={null} />);
    expect(html).toContain("Check-in link");
    expect(html).toContain("(limit reached)");
  });
});

function notCounted(overrides: Partial<NotCountedItem> = {}): NotCountedItem {
  return {
    id: "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e",
    cvSubmissionId: "6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f",
    cvCode: "VSG-CV-000456",
    name: "Mohan Rao",
    tradeLabel: "Welder",
    cvStatus: "received",
    outcome: "monthly_limit",
    createdAt: new Date("2026-12-01T05:00:00Z"),
    referrer: { id: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", name: "Ravi Kumar", code: "7KQ2MX", status: "active" },
    ...overrides,
  };
}

describe("Not counted table", () => {
  it("links the CV and the referrer, names the reason and the next step, and shows no phone number", () => {
    const html = render(<NotCountedTable items={[notCounted()]} empty={<p>empty</p>} footer={null} />);
    expect(html).toContain("/admin/cv-submissions/6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f");
    expect(html).toContain("/admin/referrals?referrer=0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d");
    expect(html).toContain("VSG-CV-000456");
    expect(html).toContain("Over the monthly limit");
    expect(html).toContain("Add a referral");
    expect(html).not.toMatch(/\+91|tel:/);
  });

  it("labels self-referrals and people who applied before", () => {
    const html = render(<NotCountedTable items={[notCounted({ outcome: "self_referral" }), notCounted({ id: "2b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e", outcome: "already_known" })]} empty={<p>empty</p>} footer={null} />);
    expect(html).toContain("Own number (self-referral)");
    expect(html).toContain("Already applied before");
  });

  it("shows the empty state", () => {
    expect(render(<NotCountedTable items={[]} empty={<p>Every referred CV counted</p>} footer={null} />)).toContain("Every referred CV counted");
  });
});
