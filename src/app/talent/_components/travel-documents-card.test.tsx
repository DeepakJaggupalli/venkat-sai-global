import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { translate } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import type { CandidateProfileRow } from "@/modules/candidates/types";
import type { SessionUser } from "@/modules/identity/session";
import type { TravelHomeSummary } from "@/modules/travel-documents/types";

import { TravelDocumentsHomeCard, TravelHomeCardView, type TravelHomeLabels } from "./travel-documents-card";

const mocks = vi.hoisted(() => ({ featureOff: vi.fn(), getTravelHomeSummary: vi.fn(), warn: vi.fn() }));

vi.mock("@/modules/settings/feature-gate", () => ({ featureOff: mocks.featureOff }));
vi.mock("@/modules/travel-documents/queries", () => ({ getTravelHomeSummary: mocks.getTravelHomeSummary }));
vi.mock("@/lib/logger", () => ({ logger: { warn: mocks.warn, info: vi.fn(), error: vi.fn() } }));
vi.mock("@/i18n/server", () => ({
  getT: async (ns: "worker-travel") => (key: string, vars?: Record<string, string | number>) => translate(MESSAGES.hi[ns], MESSAGES.en[ns], key, vars, "hi"),
}));

const labels: TravelHomeLabels = {
  title: "Travel documents",
  yourTurnOne: "{count} item needs you",
  yourTurnOther: "{count} items need you",
  progress: "{done} of {total} done",
  waiting: "Nothing is needed from you right now.",
  open: "Open travel checklist",
};

const summary = (over: Partial<TravelHomeSummary> = {}): TravelHomeSummary => ({ yourTurn: 0, done: 3, total: 8, journeys: 1, ...over });
const view = (s: TravelHomeSummary | null) => renderToStaticMarkup(<TravelHomeCardView summary={s} labels={labels} />);

describe("TravelHomeCardView", () => {
  it("says how many items need the worker, singular and plural, and links to the travel page", () => {
    const one = view(summary({ yourTurn: 1 }));
    expect(one).toContain("1 item needs you");
    expect(one).toContain('data-testid="travel-home-your-turn"');
    expect(one).toContain("3 of 8 done");
    expect(one).toContain('href="/talent/travel"');
    expect(one).toContain("Open travel checklist");
    expect(view(summary({ yourTurn: 4 }))).toContain("4 items need you");
  });

  it("tells the worker nothing is needed when everything waits on others", () => {
    const html = view(summary({ yourTurn: 0 }));
    expect(html).toContain("Nothing is needed from you right now.");
    expect(html).not.toContain("travel-home-your-turn");
  });

  it("hides the progress line when no checklist items are counted, and renders nothing without a summary", () => {
    expect(view(summary({ yourTurn: 2, done: 0, total: 0 }))).not.toContain(" of 0 done");
    expect(view(null)).toBe("");
  });
});

describe("TravelDocumentsHomeCard", () => {
  const user = { id: "u1" } as SessionUser;
  const candidate = { id: "c1" } as CandidateProfileRow;
  const render = async () => {
    const node = await TravelDocumentsHomeCard({ user, candidate });
    return node ? renderToStaticMarkup(node) : "";
  };

  beforeEach(() => {
    mocks.featureOff.mockReset().mockResolvedValue(false);
    mocks.getTravelHomeSummary.mockReset().mockResolvedValue(summary({ yourTurn: 2 }));
    mocks.warn.mockReset();
  });

  it("renders in the worker's language for the signed-in candidate", async () => {
    const html = await render();
    expect(mocks.getTravelHomeSummary).toHaveBeenCalledWith({ user, candidate });
    expect(html).toContain(MESSAGES.hi["worker-travel"]["home.title"]);
    expect(html).toContain(translate(MESSAGES.hi["worker-travel"], MESSAGES.en["worker-travel"], "home.yourTurn_other", { count: 2 }, "hi"));
  });

  it("renders nothing while the switch is off, without loading anything", async () => {
    mocks.featureOff.mockResolvedValue(true);
    expect(await render()).toBe("");
    expect(mocks.featureOff).toHaveBeenCalledWith("ops.travel_documents");
    expect(mocks.getTravelHomeSummary).not.toHaveBeenCalled();
  });

  it("renders nothing when nothing is being prepared", async () => {
    mocks.getTravelHomeSummary.mockResolvedValue(null);
    expect(await render()).toBe("");
  });

  it("keeps the dashboard working when loading fails, logging only the error name", async () => {
    mocks.getTravelHomeSummary.mockRejectedValue(new TypeError("secret detail"));
    expect(await render()).toBe("");
    expect(mocks.warn).toHaveBeenCalledWith("Travel documents home card failed", { errorName: "TypeError" });
  });
});
