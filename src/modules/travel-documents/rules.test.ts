import { describe, expect, it } from "vitest";

import { CANDIDATE_DOCUMENT_TYPES } from "@/db/schema/candidates";
import { CV_SUBMISSION_DOCUMENT_KINDS } from "@/db/schema/cv-submissions";
import { MOBILISATION_STATUSES } from "@/db/schema/recruitment";
import { defaultMobilisationChecklist } from "@/modules/recruitment/mobilisation-rules";

import {
  checklistTone,
  CV_FILE_HELPFUL_KINDS,
  CV_FILE_REQUIRED_KINDS,
  CV_TRAVEL_STATUSES,
  cvTravelFile,
  isCvTravelStatus,
  isOpenMobilisationStatus,
  isPreDepartureStatus,
  isTravelItemKey,
  mobilisationTone,
  needsWorker,
  OPEN_MOBILISATION_STATUSES,
  PRE_DEPARTURE_STATUSES,
  TRAVEL_ITEM_KEYS,
  TRAVEL_PROFILE_DOCUMENT_TYPES,
  travelProgress,
} from "./rules";
import { PASSPORT_SEVA, TRAVEL_INFO_LINKS, TRAVEL_ITEM_SOURCES, travelItemSources } from "./sources";

const item = (over: Partial<Parameters<typeof travelProgress>[0][number]> = {}) => ({ isRequired: true, status: "pending" as const, responsibleParty: "candidate" as const, ...over });

describe("travel item keys", () => {
  it("are exactly the keys of the default mobilisation checklist, in its order", () => {
    expect([...TRAVEL_ITEM_KEYS]).toEqual(defaultMobilisationChecklist({ emigrationCheckStatus: null }).map((k) => k.key));
    expect(defaultMobilisationChecklist({ emigrationCheckStatus: "ecnr" }).map((k) => k.key)).toEqual([...TRAVEL_ITEM_KEYS]);
  });

  it("recognises template keys only", () => {
    expect(isTravelItemKey("passport_validity")).toBe(true);
    expect(isTravelItemKey("police_clearance")).toBe(false);
    expect(isTravelItemKey(null)).toBe(false);
    expect(isTravelItemKey(undefined)).toBe(false);
  });
});

describe("status sets", () => {
  it("show every mobilisation except completed and cancelled; count pre-departure ones on the home card", () => {
    expect([...OPEN_MOBILISATION_STATUSES].sort()).toEqual(MOBILISATION_STATUSES.filter((s) => s !== "completed" && s !== "cancelled").sort());
    expect([...PRE_DEPARTURE_STATUSES].sort()).toEqual(MOBILISATION_STATUSES.filter((s) => !["departed", "arrived", "completed", "cancelled"].includes(s)).sort());
    for (const s of PRE_DEPARTURE_STATUSES) expect(OPEN_MOBILISATION_STATUSES).toContain(s);
    for (const s of MOBILISATION_STATUSES) expect(isPreDepartureStatus(s), s).toBe((PRE_DEPARTURE_STATUSES as readonly string[]).includes(s));
    for (const s of MOBILISATION_STATUSES) expect(isOpenMobilisationStatus(s), s).toBe(s !== "completed" && s !== "cancelled");
  });

  it("give each journey status a badge tone", () => {
    expect(mobilisationTone("on_hold")).toBe("warning");
    for (const s of ["departed", "arrived", "completed"] as const) expect(mobilisationTone(s)).toBe("success");
    expect(mobilisationTone("cancelled")).toBe("neutral");
    for (const s of ["not_started", "documents_pending", "medical", "visa_processing", "emigration_clearance", "travel_booked"] as const) expect(mobilisationTone(s)).toBe("brand");
  });

  it("put CVs at Selected, Medical, Visa and Ticket on the travel page", () => {
    expect([...CV_TRAVEL_STATUSES]).toEqual(["selected", "medical", "visa", "ticket"]);
    expect(isCvTravelStatus("visa")).toBe(true);
    expect(isCvTravelStatus("departed")).toBe(false);
    expect(isCvTravelStatus("received")).toBe(false);
  });

  it("use real CV document kinds and profile document types", () => {
    for (const k of [...CV_FILE_REQUIRED_KINDS, ...CV_FILE_HELPFUL_KINDS]) expect(CV_SUBMISSION_DOCUMENT_KINDS).toContain(k);
    for (const type of TRAVEL_PROFILE_DOCUMENT_TYPES) expect(CANDIDATE_DOCUMENT_TYPES).toContain(type);
    expect(TRAVEL_PROFILE_DOCUMENT_TYPES).not.toContain("resume");
  });
});

describe("needsWorker", () => {
  it("is true only for the worker's own items still to send or returned", () => {
    expect(needsWorker({ responsibleParty: "candidate", status: "pending" })).toBe(true);
    expect(needsWorker({ responsibleParty: "candidate", status: "rejected" })).toBe(true);
    for (const status of ["submitted", "verified", "not_applicable"] as const) expect(needsWorker({ responsibleParty: "candidate", status })).toBe(false);
    for (const party of ["venkat_sai", "employer", "partner"] as const) expect(needsWorker({ responsibleParty: party, status: "pending" })).toBe(false);
  });
});

describe("travelProgress", () => {
  it("counts progress over required items (done = verified or not applicable) and the worker's turn over all items", () => {
    const progress = travelProgress([
      item({ status: "verified" }),
      item({ status: "not_applicable", responsibleParty: "venkat_sai" }),
      item({ status: "rejected" }),
      item({ status: "submitted" }),
      item({ status: "pending", responsibleParty: "venkat_sai" }),
      item({ status: "pending", isRequired: false }),
      item({ status: "submitted", isRequired: false, responsibleParty: "venkat_sai" }),
      item({ status: "verified", isRequired: false }),
    ]);
    expect(progress).toEqual({ done: 2, total: 5, yourTurn: 2, beingChecked: 2 });
  });

  it("never says nothing is needed while an optional item still waits for the worker", () => {
    expect(travelProgress([item({ status: "verified" }), item({ status: "pending", isRequired: false })])).toEqual({ done: 1, total: 1, yourTurn: 1, beingChecked: 0 });
  });

  it("is empty for no items", () => {
    expect(travelProgress([])).toEqual({ done: 0, total: 0, yourTurn: 0, beingChecked: 0 });
  });
});

describe("checklistTone", () => {
  it("maps each status to a tone", () => {
    expect(checklistTone("pending")).toBe("neutral");
    expect(checklistTone("submitted")).toBe("info");
    expect(checklistTone("verified")).toBe("success");
    expect(checklistTone("not_applicable")).toBe("neutral");
    expect(checklistTone("rejected")).toBe("danger");
  });
});

describe("cvTravelFile", () => {
  const d = (iso: string) => new Date(`${iso}T10:00:00Z`);

  it("needs everything when nothing was received", () => {
    const file = cvTravelFile([]);
    expect(file).toMatchObject({ done: 0, total: 4, complete: false });
    expect(file.required.map((r) => r.kind)).toEqual([...CV_FILE_REQUIRED_KINDS]);
    expect(file.required.every((r) => !r.received && r.receivedAt === null)).toBe(true);
    expect(file.helpful).toEqual([
      { kind: "certificate", count: 0 },
      { kind: "licence", count: 0 },
    ]);
  });

  it("is partial with the latest date per kind, a kind twice counted once, and helpful counts", () => {
    const file = cvTravelFile([
      { kind: "photo", receivedAt: d("2026-11-01") },
      { kind: "photo", receivedAt: d("2026-11-20") },
      { kind: "passport_first_page", receivedAt: d("2026-11-05") },
      { kind: "certificate", receivedAt: d("2026-11-02") },
      { kind: "certificate", receivedAt: d("2026-11-03") },
      { kind: "other", receivedAt: d("2026-11-03") },
    ]);
    expect(file).toMatchObject({ done: 2, total: 4, complete: false });
    expect(file.required.find((r) => r.kind === "photo")).toEqual({ kind: "photo", received: true, receivedAt: d("2026-11-20") });
    expect(file.required.find((r) => r.kind === "passport_cover")).toEqual({ kind: "passport_cover", received: false, receivedAt: null });
    expect(file.helpful).toEqual([
      { kind: "certificate", count: 2 },
      { kind: "licence", count: 0 },
    ]);
  });

  it("is complete with all four kinds, also when only kinds are known", () => {
    const file = cvTravelFile(CV_FILE_REQUIRED_KINDS.map((kind) => ({ kind })));
    expect(file).toMatchObject({ done: 4, total: 4, complete: true });
    expect(file.required.every((r) => r.received && r.receivedAt === null)).toBe(true);
  });
});

describe("official sources", () => {
  const OFFICIAL_HOSTS = ["emigrate.gov.in", "www.mea.gov.in", "mea.gov.in", "msde.gov.in", "www.passportindia.gov.in", "passportindia.gov.in"];

  it("link every legal item to an https page on an official Government of India host", () => {
    const links = [...Object.values(TRAVEL_ITEM_SOURCES).flat(), ...TRAVEL_INFO_LINKS.map((l) => ({ kind: "official" as const, source: l.source }))];
    expect(links.length).toBeGreaterThan(0);
    for (const { source } of links) {
      const url = new URL(source.url);
      expect(url.protocol, source.url).toBe("https:");
      expect(OFFICIAL_HOSTS, source.url).toContain(url.hostname);
    }
    for (const key of ["employment_visa", "emigration_clearance", "pre_departure_orientation", "insurance"] as const) {
      expect(travelItemSources(key).some((l) => l.kind === "official"), key).toBe(true);
    }
  });

  it("offer Passport Seva as a renewal link, not as a legal source", () => {
    expect(travelItemSources("passport_validity")).toEqual([{ kind: "renew", source: PASSPORT_SEVA }]);
    expect(travelItemSources("travel_ticket")).toEqual([]);
    expect(travelItemSources(null)).toEqual([]);
  });
});
