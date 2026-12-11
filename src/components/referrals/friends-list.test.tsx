import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

import { toWorkerReferralItem } from "@/modules/referrals/attribution";
import { referTranslator } from "@/modules/referrals/i18n";

import { FriendsList } from "./friends-list";

const at = new Date("2026-12-01T06:00:00Z");
const items = [
  toWorkerReferralItem({ name: "Suresh Babu Naidu", status: "departed", createdAt: at }),
  toWorkerReferralItem({ name: "K. Mohan Rao", status: "trade_test", createdAt: at }),
  toWorkerReferralItem({ name: "Kiran Varma", status: "received", createdAt: at }),
];

describe("FriendsList", () => {
  it("shows first names, plain stages, the totals and the privacy line, never a surname or reward", () => {
    const html = renderToStaticMarkup(<FriendsList view={{ items, counts: { applied: 3, placed: 1, thisMonth: 2 } }} t={referTranslator("en")} locale="en" />);
    for (const name of ["Suresh", "Mohan", "Kiran"]) expect(html).toContain(name);
    for (const surname of ["Naidu", "Babu", "Rao", "Varma", "K."]) expect(html).not.toContain(surname);
    expect(html).toContain("Flown abroad");
    expect(html).toContain("In progress");
    expect(html).toContain("CV received");
    expect(html).toContain("3 friends applied through your link");
    expect(html).toContain("1 has flown abroad for a job");
    expect(html).toMatch(/Applied 1 Dec 2026/);
    expect(html).not.toMatch(/reward|paid|due|₹|amount/i);
    expect(html).not.toContain('data-testid="worker-referral-empty"');
  });

  it("has an empty state and translates", () => {
    const empty = renderToStaticMarkup(<FriendsList view={{ items: [], counts: { applied: 0, placed: 0, thisMonth: 0 } }} t={referTranslator("en")} locale="en" />);
    expect(empty).toContain('data-testid="worker-referral-empty"');
    expect(empty).not.toContain('data-testid="worker-referral-count"');
    const telugu = renderToStaticMarkup(<FriendsList view={{ items, counts: { applied: 3, placed: 0, thisMonth: 0 } }} t={referTranslator("te")} locale="te" />);
    expect(telugu).toContain("దరఖాస్తు చేసిన స్నేహితులు");
    expect(telugu).not.toContain("Friends who applied");
  });
});
