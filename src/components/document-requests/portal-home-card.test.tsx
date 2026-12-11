import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { translate } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import type { CandidateProfileRow } from "@/modules/candidates/types";
import type { SessionUser } from "@/modules/identity/session";

import { DocumentRequestsHomeCard, DocumentRequestsHomeCardView, type DocumentRequestsHomeLabels } from "./portal-home-card";

const mocks = vi.hoisted(() => ({ featureOff: vi.fn(), getPortalHomeSummary: vi.fn(), warn: vi.fn() }));

vi.mock("@/modules/settings/feature-gate", () => ({ featureOff: mocks.featureOff }));
vi.mock("@/modules/document-requests/queries", () => ({ getPortalHomeSummary: mocks.getPortalHomeSummary }));
vi.mock("@/lib/logger", () => ({ logger: { warn: mocks.warn, info: vi.fn(), error: vi.fn() } }));
vi.mock("@/i18n/server", () => ({
  getT: async (ns: "worker-documents") => (key: string, vars?: Record<string, string | number>) => translate(MESSAGES.te[ns], MESSAGES.en[ns], key, vars, "te"),
}));

const labels: DocumentRequestsHomeLabels = {
  title: "Documents we asked for",
  countOne: "{count} document to send",
  countOther: "{count} documents to send",
  checking: "We received your documents and are checking them.",
  open: "Send documents",
};

const view = (summary: { toSend: number; checking: number } | null) => renderToStaticMarkup(<DocumentRequestsHomeCardView summary={summary} labels={labels} />);

describe("DocumentRequestsHomeCardView", () => {
  it("renders nothing without a summary or with nothing open", () => {
    expect(view(null)).toBe("");
    expect(view({ toSend: 0, checking: 0 })).toBe("");
  });

  it("counts the documents still to send, singular and plural, and links to the request page", () => {
    const one = view({ toSend: 1, checking: 0 });
    expect(one).toContain("1 document to send");
    expect(one).toContain('data-testid="document-requests-home-card"');
    expect(one).toContain('href="/talent/document-requests"');
    expect(one).toContain("Send documents");
    expect(one).not.toContain(labels.checking);
    const three = view({ toSend: 3, checking: 2 });
    expect(three).toContain("3 documents to send");
    expect(three).not.toContain(labels.checking);
  });

  it("says the documents are being checked when nothing is left to send", () => {
    const html = view({ toSend: 0, checking: 2 });
    expect(html).toContain(labels.checking);
    expect(html).not.toContain("to send");
    expect(html).toContain('href="/talent/document-requests"');
  });
});

describe("DocumentRequestsHomeCard", () => {
  const user = { id: "u1" } as SessionUser;
  const candidate = { id: "c1" } as CandidateProfileRow;
  const render = async () => {
    const node = await DocumentRequestsHomeCard({ user, candidate });
    return node ? renderToStaticMarkup(node) : "";
  };

  beforeEach(() => {
    mocks.featureOff.mockReset().mockResolvedValue(false);
    mocks.getPortalHomeSummary.mockReset().mockResolvedValue({ toSend: 2, checking: 0 });
    mocks.warn.mockReset();
  });

  it("renders in the worker's language for the signed-in candidate", async () => {
    const html = await render();
    expect(mocks.getPortalHomeSummary).toHaveBeenCalledWith({ user, candidate });
    expect(html).toContain(MESSAGES.te["worker-documents"]["home.title"]);
    expect(html).toContain(translate(MESSAGES.te["worker-documents"], MESSAGES.en["worker-documents"], "home.count_other", { count: 2 }, "te"));
  });

  it("renders nothing while the switch is off, without loading anything", async () => {
    mocks.featureOff.mockResolvedValue(true);
    expect(await render()).toBe("");
    expect(mocks.featureOff).toHaveBeenCalledWith("ops.document_requests");
    expect(mocks.getPortalHomeSummary).not.toHaveBeenCalled();
  });

  it("renders nothing when nothing is open", async () => {
    mocks.getPortalHomeSummary.mockResolvedValue(null);
    expect(await render()).toBe("");
  });

  it("keeps the dashboard working when loading fails, logging only the error name", async () => {
    mocks.getPortalHomeSummary.mockRejectedValue(new TypeError("secret detail"));
    expect(await render()).toBe("");
    expect(mocks.warn).toHaveBeenCalledWith("Document requests home card failed", { errorName: "TypeError" });
  });
});
