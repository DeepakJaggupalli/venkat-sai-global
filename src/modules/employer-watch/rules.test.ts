import { describe, expect, it } from "vitest";

import { CV_SUBMISSION_STATUSES } from "@/db/schema/cv-submissions";
import { EMPLOYER_WATCH_LEVELS, EMPLOYER_WATCH_REASONS, EMPLOYER_WATCH_SOURCES } from "@/db/schema/employer-watch";
import { REQUIREMENT_STATUSES } from "@/db/schema/operations";
import { MOBILISATION_STATUSES, WORKFLOW_STAGE_CATEGORIES } from "@/db/schema/recruitment";
import type { FeatureKey } from "@/config/features";
import { guideFor } from "@/config/portal-guides";

import { WATCH_LEVEL_LABELS, WATCH_LEVEL_TONE, WATCH_LEVELS, WATCH_REASON_LABELS, WATCH_REASONS, WATCH_SOURCE_LABELS, WATCH_SOURCES } from "./constants";
import { employerWatchCardHref, employerWatchListHref, employerWatchNewHref } from "./links";
import {
  addWorkerBlockedMessage,
  canFlagLevel,
  cvMoveSendsWorker,
  defaultWatchTab,
  doNotSendMessage,
  effectiveLevel,
  mobilisationMoveSendsWorker,
  pipelineMoveSendsWorker,
  reasonList,
  requirementMoveStartsDelivery,
  subjectRef,
  unallowedFlags,
} from "./rules";

describe("pipelineMoveSendsWorker", () => {
  it.each([
    ["screening", "interview"],
    ["assessment", "decision"],
    ["decision", "offer"],
    ["offer", "pre_joining"],
    ["rejected", "interview"],
    ["applied", "interview"],
  ] as const)("%s → %s sends the worker forward", (from, to) => {
    expect(pipelineMoveSendsWorker(from, to)).toBe(true);
  });

  it.each([
    ["interview", "interview"],
    ["pre_joining", "pre_joining"],
    ["joined", "offer"],
    ["applied", "screening"],
    ["applied", "assessment"],
    ["offer", "joined"],
  ] as const)("%s → %s does not", (from, to) => {
    expect(pipelineMoveSendsWorker(from, to)).toBe(false);
  });

  it("never blocks stopping an application", () => {
    for (const from of WORKFLOW_STAGE_CATEGORIES) for (const to of ["rejected", "closed", "withdrawn"] as const) expect(pipelineMoveSendsWorker(from, to)).toBe(false);
  });
});

describe("cvMoveSendsWorker", () => {
  it.each([
    ["trade_test", "selected"],
    ["selected", "medical"],
    ["visa", "ticket"],
    ["ticket", "departed"],
    ["on_hold", "visa"],
    ["not_suitable", "selected"],
  ] as const)("%s → %s sends the worker forward", (from, to) => {
    expect(cvMoveSendsWorker(from, to)).toBe(true);
  });

  it.each([
    ["departed", "visa"],
    ["received", "contacted"],
    ["received", "trade_test"],
    ["visa", "visa"],
  ] as const)("%s → %s does not", (from, to) => {
    expect(cvMoveSendsWorker(from, to)).toBe(false);
  });

  it("never blocks holding or closing a CV", () => {
    for (const from of CV_SUBMISSION_STATUSES) for (const to of ["on_hold", "not_suitable"] as const) expect(cvMoveSendsWorker(from, to)).toBe(false);
  });
});

describe("mobilisationMoveSendsWorker", () => {
  it.each([
    ["documents_pending", "medical"],
    ["visa_processing", "travel_booked"],
    ["travel_booked", "departed"],
    ["on_hold", "travel_booked"],
  ] as const)("%s → %s sends the worker forward", (from, to) => {
    expect(mobilisationMoveSendsWorker(from, to)).toBe(true);
  });

  it.each([
    ["departed", "arrived"],
    ["arrived", "completed"],
    ["not_started", "documents_pending"],
    ["departed", "travel_booked"],
  ] as const)("%s → %s does not", (from, to) => {
    expect(mobilisationMoveSendsWorker(from, to)).toBe(false);
  });

  it("never blocks holding or cancelling", () => {
    for (const from of MOBILISATION_STATUSES) for (const to of ["on_hold", "cancelled"] as const) expect(mobilisationMoveSendsWorker(from, to)).toBe(false);
  });
});

describe("requirementMoveStartsDelivery", () => {
  it.each([
    ["under_review", "approved"],
    ["on_hold", "sourcing"],
    ["on_hold", "in_progress"],
    ["on_hold", "partially_filled"],
  ] as const)("%s → %s starts delivery", (from, to) => {
    expect(requirementMoveStartsDelivery(from, to)).toBe(true);
  });

  it.each([
    ["on_hold", "filled"],
    ["sourcing", "in_progress"],
    ["approved", "sourcing"],
  ] as const)("%s → %s does not", (from, to) => {
    expect(requirementMoveStartsDelivery(from, to)).toBe(false);
  });

  it("never blocks holding or cancelling", () => {
    for (const from of REQUIREMENT_STATUSES) for (const to of ["on_hold", "cancelled"] as const) expect(requirementMoveStartsDelivery(from, to)).toBe(false);
  });
});

describe("effectiveLevel", () => {
  it("takes the highest active level, or null", () => {
    expect(effectiveLevel([])).toBeNull();
    expect(effectiveLevel(["watch"])).toBe("watch");
    expect(effectiveLevel(["watch", "do_not_send", "watch"])).toBe("do_not_send");
    expect(effectiveLevel(["do_not_send", "watch"])).toBe("do_not_send");
  });
});

describe("unallowedFlags", () => {
  const flags = [{ id: "a" }, { id: "b" }];
  it("returns nothing when every flag is allowed", () => {
    expect(unallowedFlags(flags, new Set(["a", "b"]))).toEqual([]);
  });
  it("returns a newer flag that has no allowance", () => {
    expect(unallowedFlags(flags, new Set(["a"]))).toEqual([{ id: "b" }]);
    expect(unallowedFlags(flags, new Set())).toEqual(flags);
  });
});

describe("canFlagLevel", () => {
  const can = (...p: string[]) => new Set(p);
  it.each([
    [[], "watch", false],
    [[], "do_not_send", false],
    [["candidates.manage"], "watch", true],
    [["candidates.manage"], "do_not_send", false],
    [["orgs.manage"], "watch", true],
    [["orgs.manage"], "do_not_send", true],
    [["orgs.manage", "candidates.manage"], "do_not_send", true],
    [["orgs.view", "candidates.view"], "watch", false],
  ] as const)("%j may add %s: %s", (permissions, level, expected) => {
    expect(canFlagLevel(can(...permissions), level)).toBe(expected);
  });
});

describe("subjectRef and defaultWatchTab", () => {
  it("maps each subject to its kind", () => {
    expect(subjectRef({ requirementId: "r" })).toEqual({ kind: "requirement", id: "r" });
    expect(subjectRef({ candidateId: "c" })).toEqual({ kind: "candidate", id: "c" });
    expect(subjectRef({ cvSubmissionId: "v" })).toEqual({ kind: "cv_submission", id: "v" });
  });
  it("opens on Do not send only when there is one", () => {
    expect(defaultWatchTab({ do_not_send: 1, watch: 0, cleared: 0 })).toBe("do_not_send");
    expect(defaultWatchTab({ do_not_send: 0, watch: 3, cleared: 2 })).toBe("watch");
    expect(defaultWatchTab({ do_not_send: 0, watch: 0, cleared: 0 })).toBe("watch");
  });
});

describe("doNotSendMessage", () => {
  it("names the employer and the reason labels, once each, with the subject noun", () => {
    const message = doNotSendMessage({ employerName: "Gulf Build Co", reasons: ["unpaid_wages", "late_pay", "unpaid_wages"], subject: "requirement" });
    expect(message).toContain("Gulf Build Co");
    expect(message).toContain("(Unpaid wages, Late pay)");
    expect(message).toContain("allow this requirement");
    expect(message).not.toContain("!");
  });
  it("uses the worker noun for pipeline and CV steps", () => {
    expect(doNotSendMessage({ employerName: "X", reasons: ["other"], subject: "candidate" })).toContain("allow this worker");
    expect(doNotSendMessage({ employerName: "X", reasons: ["other"], subject: "cv_submission" })).toContain("allow this worker");
  });
  it("lists reasons in the order given", () => {
    expect(reasonList(["abuse", "unsafe_work"])).toBe("Abuse or harassment, Unsafe work");
  });
});

describe("addWorkerBlockedMessage", () => {
  it("names the employer and reasons and offers the job's requirement only when it can be allowed", () => {
    const withRequirement = addWorkerBlockedMessage({ employerName: "Gulf Build Co", reasons: ["late_pay", "late_pay"], requirementCanBeAllowed: true });
    expect(withRequirement).toContain("Gulf Build Co is on the employer watch list (Late pay)");
    expect(withRequirement).toContain("Adding a worker to this employer's job is blocked");
    expect(withRequirement).toContain("allow the job's requirement on its page, or the worker on an application they already have with this employer");
    expect(withRequirement).not.toContain("!");

    const withoutRequirement = addWorkerBlockedMessage({ employerName: "Gulf Build Co", reasons: ["abuse"], requirementCanBeAllowed: false });
    expect(withoutRequirement).not.toContain("requirement");
    expect(withoutRequirement).toContain("allow the worker on an application they already have with this employer, with a reason, or clear the flag");
    // Never the pipeline wording: the worker has no page with this employer yet.
    expect(withoutRequirement).not.toContain("allow this worker on its page");
  });
});

describe("help guide", () => {
  it("hides the watch list section while its switch is off, and keeps it when switches are not given", () => {
    const ids = (features: ReadonlySet<FeatureKey> | null) => guideFor("admin", ["orgs.view"], features).sections.map((s) => s.id);
    expect(ids(null)).toContain("employer-watch-list");
    expect(ids(new Set<FeatureKey>(["ops.employer_watch"]))).toContain("employer-watch-list");
    expect(ids(new Set<FeatureKey>())).not.toContain("employer-watch-list");
  });
});

describe("labels", () => {
  it("cover every schema value, in the same order", () => {
    expect(WATCH_LEVELS).toEqual([...EMPLOYER_WATCH_LEVELS]);
    expect(WATCH_REASONS).toEqual([...EMPLOYER_WATCH_REASONS]);
    expect(WATCH_SOURCES).toEqual([...EMPLOYER_WATCH_SOURCES]);
    for (const level of EMPLOYER_WATCH_LEVELS) {
      expect(WATCH_LEVEL_LABELS[level]).toBeTruthy();
      expect(WATCH_LEVEL_TONE[level]).toBeTruthy();
    }
    for (const reason of EMPLOYER_WATCH_REASONS) expect(WATCH_REASON_LABELS[reason]).toBeTruthy();
    for (const source of EMPLOYER_WATCH_SOURCES) expect(WATCH_SOURCE_LABELS[source]).toBeTruthy();
  });
});

describe("links", () => {
  const orgId = "11111111-1111-4111-8111-111111111111";
  const cvId = "22222222-2222-4222-8222-222222222222";

  it("builds the documented /new URL and leaves out empty values", () => {
    expect(employerWatchNewHref()).toBe("/admin/employer-watch/new");
    expect(employerWatchNewHref({ cvSubmissionId: cvId, source: "help_request", organizationId: null })).toBe(`/admin/employer-watch/new?cv=${cvId}&source=help_request`);
    expect(employerWatchNewHref({ organizationId: orgId, cvSubmissionId: cvId, source: "checkin", reason: "contract_switching" })).toBe(
      `/admin/employer-watch/new?organizationId=${orgId}&cv=${cvId}&source=checkin&reason=contract_switching`,
    );
  });

  it("encodes values", () => {
    expect(employerWatchNewHref({ reason: "a b&c" })).toBe("/admin/employer-watch/new?reason=a+b%26c");
  });

  it("links the list tabs and the employer's card", () => {
    expect(employerWatchListHref()).toBe("/admin/employer-watch");
    expect(employerWatchListHref("cleared")).toBe("/admin/employer-watch?tab=cleared");
    expect(employerWatchCardHref(orgId)).toBe(`/admin/organizations/${orgId}#employer-watch`);
    expect(employerWatchCardHref(orgId).endsWith("#employer-watch")).toBe(true);
  });
});
