/**
 * Integration tests for the employer watch list against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_watch
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_watch npx vitest run --project integration src/modules/employer-watch
 *   node scripts/test-db.mjs vsg_test_watch --drop
 * Skipped unless DATABASE_URL points at a vsg_test_* database.
 */
import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("employer watch list (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { and, eq } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { EMPLOYER_PERMISSIONS } = await import("@/config/permissions");
  const { setFeatureFlag } = await import("@/modules/settings");
  const { createUser, seedReferenceData, staffContext, tasksSince } = await import("@/modules/organizations/testing");
  const recruitment = await import("@/modules/recruitment/service");
  const requirementsSvc = await import("@/modules/operations/requirements");
  const cvSvc = await import("@/modules/operations/cv-submissions");
  const approvals = await import("@/modules/approvals/service");
  const { assertCanSendWorkers } = await import("./guard");
  const watch = await import("./service");
  const queries = await import("./queries");
  type OrgContext = import("@/modules/identity/authz").OrgContext<"employer">;
  type OrgType = (typeof s.organizations.$inferInsert)["type"];
  type CvSubmissionStatus = import("@/db/schema/cv-submissions").CvSubmissionStatus;

  const tag = randomUUID().replace(/[^a-f]/g, "").slice(0, 6).padEnd(6, "q");
  const DETAILS = `Wages unpaid for two months (watch test ${tag})`;
  const DAY = 86_400_000;
  /** A random lower-case word, so names never look alike across runs on the same database. */
  const word = () => [...randomUUID().replace(/-/g, "").slice(0, 8)].map((c) => String.fromCharCode(97 + Number.parseInt(c, 16))).join("");

  await seedReferenceData();
  await recruitment.seedDefaultWorkflow();
  await setFeatureFlag("ops.employer_watch", true, null);

  const admin = staffContext(await createUser({ isStaff: true, displayName: "Watch admin" }));
  const caseworker = staffContext(await createUser({ isStaff: true, displayName: "Caseworker" }), ["candidates.view", "candidates.manage", "orgs.view", "recruitment.view"]);
  const staffActor = recruitment.asStaff(admin);

  afterAll(async () => {
    await setFeatureFlag("ops.employer_watch", true, null);
    await pool.end();
  });

  // ---------------------------------------------------------------- fixtures
  async function makeOrg(type: OrgType, name: string) {
    const [org] = await db
      .insert(s.organizations)
      .values({ type, name, slug: `watch-${randomUUID().slice(0, 12)}`, status: "verified", countryCode: "IN" })
      .returning();
    return org!;
  }

  async function employerContext(organization: typeof s.organizations.$inferSelect): Promise<OrgContext> {
    const user = await createUser({ displayName: "Employer HR" });
    return {
      orgType: "employer",
      user,
      sessionId: `session-${user.id}`,
      organization,
      membership: { id: randomUUID(), status: "active", jobTitle: null, department: null },
      role: { id: randomUUID(), key: "owner", name: "Owner" },
      permissions: new Set(EMPLOYER_PERMISSIONS.map((p) => p.key)),
      isOwner: true,
    };
  }

  async function makeCandidate(name: string) {
    const user = await createUser({ displayName: name });
    const [row] = await db
      .insert(s.candidateProfiles)
      .values({ userId: user.id, headline: `${name}, welder`, currentJobTitle: "TIG welder", totalExperienceMonths: 60, visibility: "public_to_employers" })
      .returning({ id: s.candidateProfiles.id });
    return { kind: "candidate" as const, userId: user.id, candidateId: row!.id, user };
  }

  async function makeJob(organizationId: string, values: Partial<typeof s.jobs.$inferInsert> = {}) {
    const id = randomUUID().slice(0, 8);
    const [job] = await db
      .insert(s.jobs)
      .values({ code: `VSG-JOB-W${id}`, slug: `watch-job-${id}`, title: "TIG Welder", status: "published", publishedAt: new Date(), countryCode: "IN", organizationId, ...values })
      .returning();
    return job!;
  }

  async function makeCv(placedOrganizationId: string | null, status: CvSubmissionStatus = "visa") {
    const [row] = await db
      .insert(s.cvSubmissions)
      .values({
        code: `VSG-CV-W${randomUUID().slice(0, 8).toUpperCase()}`,
        name: "Ravi Kumar",
        phone: `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`,
        tradeLabel: "Pipe welder",
        preferredCountryCode: "AE",
        status,
        statusChangedAt: new Date(),
        consentToContact: true,
        placedOrganizationId,
      })
      .returning({ id: s.cvSubmissions.id });
    return row!.id;
  }

  const requirementLines = [{ roleTitle: "TIG welder", positions: 4, requiredSkills: ["GTAW"], salaryMin: 1800, salaryMax: 2400, salaryCurrency: "AED", salaryPeriod: "month" as const }];
  const requirementWork = {
    kind: "bulk" as const,
    title: "Welders for a shutdown",
    assessmentRequired: false,
    benefits: ["visa"],
    accommodationProvided: true,
    foodProvided: false,
    transportProvided: true,
    urgency: "high" as const,
    lines: requirementLines,
  };

  async function employerRequirement(ctx: OrgContext) {
    const created = await requirementsSvc.submitEmployerRequirement(ctx, { ...requirementWork, attachmentFileIds: [], asDraft: false } as never);
    const [row] = await db.select().from(s.requirementRequests).where(eq(s.requirementRequests.id, created.id));
    return row!;
  }

  async function requirementStatus(id: string) {
    const [row] = await db.select({ status: s.requirementRequests.status }).from(s.requirementRequests).where(eq(s.requirementRequests.id, id));
    return row!.status;
  }

  const flag = (organizationId: string, level: "watch" | "do_not_send", over: Partial<Parameters<typeof watch.addEmployerFlag>[1]> = {}) =>
    watch.addEmployerFlag(admin, { organizationId, level, reason: "unpaid_wages", details: DETAILS, ...over });

  const blocked = { code: "employer_do_not_send" };

  // ---------------------------------------------------------------- (1) adding flags
  describe("addEmployerFlag", () => {
    it("lets case workers add Watch but only employer managers add Do not send", async () => {
      const org = await makeOrg("employer", `Watch add ${tag}`);
      const since = new Date();
      const watched = await watch.addEmployerFlag(caseworker, { organizationId: org.id, level: "watch", reason: "late_pay", details: `  ${DETAILS}  ` });
      const [row] = await db.select().from(s.employerWatchFlags).where(eq(s.employerWatchFlags.id, watched.id));
      expect(row).toMatchObject({ level: "watch", reason: "late_pay", details: DETAILS, source: "staff", flaggedByUserId: caseworker.user.id, clearedAt: null });

      await expect(watch.addEmployerFlag(caseworker, { organizationId: org.id, level: "do_not_send", reason: "abuse", details: DETAILS })).rejects.toMatchObject({
        code: "forbidden",
        fieldErrors: { level: expect.any(Array) },
      });
      const dns = await flag(org.id, "do_not_send");
      expect(dns.organizationId).toBe(org.id);

      const tasks = (await tasksSince(since, "notifications.dispatch_staff")).filter((t) => t.payload.event === "employer_watch.changed");
      const mine = tasks.filter((t) => [`employer-watch:${watched.id}:added`, `employer-watch:${dns.id}:added`].includes(String(t.payload.dedupeKey)));
      expect(mine).toHaveLength(1);
      expect(mine[0]!.payload).toMatchObject({ permission: "recruitment.manage", dedupeKey: `employer-watch:${dns.id}:added`, data: { cleared: false, reason: "Unpaid wages" } });
      expect(mine[0]!.payload).not.toHaveProperty("organizationId");
      expect(JSON.stringify(mine[0]!.payload)).not.toContain(DETAILS);

      const [log] = await db.select().from(s.auditLogs).where(and(eq(s.auditLogs.action, "employer_watch.flagged"), eq(s.auditLogs.entityId, dns.id)));
      expect(log!.metadata).toMatchObject({ level: "do_not_send", reason: "unpaid_wages", source: "staff" });
      expect(JSON.stringify(log!.metadata)).not.toContain("Wages unpaid");
    });

    it("refuses partners, institutions, deleted employers, unknown CVs and blank details", async () => {
      for (const type of ["recruitment_partner", "institution"] as const) {
        const org = await makeOrg(type, `Not employer ${type} ${tag}`);
        await expect(flag(org.id, "watch")).rejects.toMatchObject({ code: "not_found" });
      }
      const gone = await makeOrg("employer", `Deleted employer ${tag}`);
      await db.update(s.organizations).set({ deletedAt: new Date() }).where(eq(s.organizations.id, gone.id));
      await expect(flag(gone.id, "watch")).rejects.toMatchObject({ code: "not_found" });

      const org = await makeOrg("employer", `Blank details ${tag}`);
      await expect(flag(org.id, "watch", { details: "   " })).rejects.toMatchObject({ code: "invalid", fieldErrors: { details: expect.any(Array) } });
      await expect(flag(org.id, "watch", { cvSubmissionId: randomUUID() })).rejects.toMatchObject({ code: "not_found" });
      const cvId = await makeCv(null, "received");
      await expect(flag(org.id, "watch", { cvSubmissionId: cvId, source: "help_request" })).resolves.toMatchObject({ organizationId: org.id });
    });
  });

  // ---------------------------------------------------------------- (2) clearing flags
  describe("clearEmployerFlag", () => {
    it("needs orgs.manage and a reason, keeps the row and refuses a second clear", async () => {
      const org = await makeOrg("employer", `Clear test ${tag}`);
      const { id } = await flag(org.id, "watch");
      await expect(watch.clearEmployerFlag(caseworker, { flagId: id, reason: "Paid" })).rejects.toMatchObject({ code: "forbidden" });
      await expect(watch.clearEmployerFlag(admin, { flagId: id, reason: "  " })).rejects.toMatchObject({ code: "invalid", fieldErrors: { reason: expect.any(Array) } });
      await watch.clearEmployerFlag(admin, { flagId: id, reason: "Arrears paid in full" });
      const [row] = await db.select().from(s.employerWatchFlags).where(eq(s.employerWatchFlags.id, id));
      expect(row).toMatchObject({ clearReason: "Arrears paid in full", clearedByUserId: admin.user.id, details: DETAILS });
      expect(row!.clearedAt).toBeInstanceOf(Date);
      await expect(watch.clearEmployerFlag(admin, { flagId: id, reason: "Again" })).rejects.toMatchObject({ code: "already_cleared" });
      await expect(watch.clearEmployerFlag(admin, { flagId: randomUUID(), reason: "Nope" })).rejects.toMatchObject({ code: "not_found" });
    });

    it("can keep a cleared Do not send employer on Watch with the same facts, and tells staff", async () => {
      const org = await makeOrg("employer", `Keep on watch ${tag}`);
      const cvId = await makeCv(org.id, "departed");
      const { id } = await flag(org.id, "do_not_send", { reason: "abuse", source: "checkin", cvSubmissionId: cvId });
      const since = new Date();
      await watch.clearEmployerFlag(admin, { flagId: id, reason: "Supervisor replaced", keepOnWatch: "on" });
      const active = await db.select().from(s.employerWatchFlags).where(and(eq(s.employerWatchFlags.organizationId, org.id), eq(s.employerWatchFlags.level, "watch")));
      expect(active).toHaveLength(1);
      expect(active[0]).toMatchObject({ reason: "abuse", details: DETAILS, source: "checkin", cvSubmissionId: cvId, clearedAt: null });
      const tasks = (await tasksSince(since, "notifications.dispatch_staff")).filter((t) => t.payload.dedupeKey === `employer-watch:${id}:cleared`);
      expect(tasks).toHaveLength(1);
      expect(tasks[0]!.payload).toMatchObject({ event: "employer_watch.changed", data: { cleared: true } });
      expect((await queries.watchLevelsFor(admin, [org.id])).get(org.id)).toBe("watch");
    });
  });

  // ---------------------------------------------------------------- (3) requirements
  describe("requirement guards", () => {
    it("block approving and resuming a Do not send employer's requirement unless allowed", async () => {
      const org = await makeOrg("employer", `Requirement employer ${tag}`);
      const ctx = await employerContext(org);
      const toApprove = await employerRequirement(ctx);
      const toReject = await employerRequirement(ctx);
      const toChange = await employerRequirement(ctx);
      await flag(org.id, "do_not_send");

      await expect(approvals.decideApproval({ requestId: toApprove.approvalRequestId!, decision: "approved", ctx: admin })).rejects.toMatchObject(blocked);
      expect(await requirementStatus(toApprove.id)).toBe("submitted");
      await approvals.decideApproval({ requestId: toReject.approvalRequestId!, decision: "rejected", reason: "Not taking this work", ctx: admin });
      expect(await requirementStatus(toReject.id)).toBe("cancelled");
      await approvals.decideApproval({ requestId: toChange.approvalRequestId!, decision: "changes_requested", reason: "Add salary", ctx: admin });
      expect(await requirementStatus(toChange.id)).toBe("draft");

      await expect(watch.allowDespiteFlag(admin, { organizationId: org.id, subject: "requirement", subjectId: toApprove.id, reason: "Paid arrears" })).resolves.toEqual({ allowed: 1 });
      await approvals.decideApproval({ requestId: toApprove.approvalRequestId!, decision: "approved", ctx: admin });
      expect(await requirementStatus(toApprove.id)).toBe("approved");

      await requirementsSvc.changeRequirementStatus(admin, toApprove.id, "on_hold", { reason: "Paused by employer" });
      await watch.removeAllowance(admin, { organizationId: org.id, subject: "requirement", subjectId: toApprove.id });
      await expect(requirementsSvc.changeRequirementStatus(admin, toApprove.id, "sourcing")).rejects.toMatchObject(blocked);
      expect(await requirementStatus(toApprove.id)).toBe("on_hold");
      await requirementsSvc.changeRequirementStatus(admin, toApprove.id, "cancelled", { reason: "Employer on the watch list" });
      expect(await requirementStatus(toApprove.id)).toBe("cancelled");
    });

    it("never block a Watch-only employer or a public requirement without an account, which gets a possible match", async () => {
      const watched = await makeOrg("employer", `Watch only ${tag}`);
      await flag(watched.id, "watch");
      const req = await employerRequirement(await employerContext(watched));
      await approvals.decideApproval({ requestId: req.approvalRequestId!, decision: "approved", ctx: admin });
      expect(await requirementStatus(req.id)).toBe("approved");

      const alNoor = await makeOrg("employer", `Al Noor Contracting LLC ${tag}`);
      await flag(alNoor.id, "do_not_send");
      const result = await requirementsSvc.submitPublicRequirement(
        {
          ...requirementWork,
          organizationName: `Al Noor Contracting ${tag}`,
          contactName: "Contact person",
          contactEmail: `watch-${tag}@vsg-test.invalid`,
          consentToContact: true,
          website: undefined,
          sourcePage: "/employers/request",
          locale: "en",
          utm: undefined,
        } as never,
        { ipHash: `ip-watch-${tag}` },
      );
      const [pub] = await db.select().from(s.requirementRequests).where(eq(s.requirementRequests.code, result.code!));
      expect(pub!.organizationId).toBeNull();
      const banner = await queries.watchForTarget(admin, { requirementId: pub!.id });
      expect(banner).toMatchObject({ kind: "possible_match", typedName: `Al Noor Contracting ${tag}` });
      expect(banner?.kind === "possible_match" ? banner.matches.map((m) => m.id) : []).toContain(alNoor.id);
      await approvals.decideApproval({ requestId: pub!.approvalRequestId!, decision: "approved", ctx: admin });
      expect(await requirementStatus(pub!.id)).toBe("approved");
    });
  });

  // ---------------------------------------------------------------- (4) Send-your-CV submissions
  describe("CV guards", () => {
    it("block moving a CV placed with a Do not send employer forward, never holding it or notes", async () => {
      const org = await makeOrg("employer", `CV employer ${tag}`);
      const other = await makeOrg("employer", `CV other ${tag}`);
      await flag(org.id, "do_not_send");
      const cvA = await makeCv(org.id);
      const cvB = await makeCv(org.id);
      const cvAllowed = await makeCv(org.id);

      await expect(cvSvc.setCvSubmissionStatus(caseworker, { id: cvA, status: "ticket" })).rejects.toMatchObject(blocked);
      await cvSvc.setCvSubmissionStatus(caseworker, { id: cvA, status: "visa", candidateNote: "Visa stamping next week." });
      await cvSvc.setCvSubmissionRemarks(caseworker, { id: cvA, remarks: "Employer flagged; waiting." });
      await cvSvc.setCvSubmissionStatus(caseworker, { id: cvA, status: "on_hold" });
      await cvSvc.setCvSubmissionStatus(caseworker, { id: cvB, status: "not_suitable" });
      await expect(cvSvc.setCvSubmissionStatus(caseworker, { id: cvA, status: "visa" })).rejects.toMatchObject(blocked);

      await watch.allowDespiteFlag(admin, { organizationId: org.id, subject: "cv_submission", subjectId: cvAllowed, reason: "Worker asked to go; arrears paid" });
      await cvSvc.setCvSubmissionStatus(caseworker, { id: cvAllowed, status: "ticket" });

      await cvSvc.setCvSubmissionStatus(caseworker, { id: await makeCv(other.id), status: "ticket" });
      await cvSvc.setCvSubmissionStatus(caseworker, { id: await makeCv(null), status: "ticket" });
      const banner = await queries.watchForTarget(admin, { cvSubmissionId: cvA });
      expect(banner).toMatchObject({ kind: "flagged", level: "do_not_send", subject: { kind: "cv_submission", id: cvA }, blocked: true });
      expect(await queries.watchForTarget(admin, { cvSubmissionId: cvAllowed })).toMatchObject({ blocked: false, allowance: { reason: "Worker asked to go; arrears paid" } });
    });
  });

  // ---------------------------------------------------------------- (5) hiring pipeline
  describe("pipeline guards", () => {
    it("block staff steps that send a worker to a Do not send employer, never the employer's own moves", async () => {
      const org = await makeOrg("employer", `Pipeline employer ${tag}`);
      const employer = recruitment.asEmployer(await employerContext(org));
      const job = await makeJob(org.id);
      const managedJob = await makeJob(org.id, { managedByVenkatSai: true });
      const ravi = await makeCandidate("Ravi Watch");
      const meera = await makeCandidate("Meera Watch");
      const assigned = await makeCandidate("Assigned Watch");
      const app = await recruitment.createApplication(ravi, { jobId: job.id, consentToShare: true });
      const toReject = await recruitment.createApplication(meera, { jobId: job.id, consentToShare: true });
      const managed = await recruitment.createApplication(ravi, { jobId: managedJob.id, consentToShare: true });
      await recruitment.transitionApplication(app.id, "shortlisted", staffActor);
      await flag(org.id, "do_not_send");

      await expect(recruitment.transitionApplication(app.id, "interview_scheduled", staffActor)).rejects.toMatchObject(blocked);
      await recruitment.transitionApplication(toReject.id, "rejected", staffActor, { rejectionReasonCode: "skills_mismatch", rejectionReason: "Not a fit" });
      await expect(recruitment.transitionApplication(toReject.id, "interview_scheduled", staffActor)).rejects.toMatchObject(blocked);

      const shared = await recruitment.shareApplicationsWithEmployer(admin, [managed.id]);
      expect(shared).toEqual([{ id: managed.id, ok: false, error: expect.stringContaining("Do not send") }]);
      const [managedRow] = await db.select({ sharedAt: s.applications.sharedWithEmployerAt }).from(s.applications).where(eq(s.applications.id, managed.id));
      expect(managedRow!.sharedAt).toBeNull();

      await expect(
        recruitment.createApplication(staffActor, { jobId: job.id, candidateId: assigned.candidateId, consentConfirmed: true, consentMethod: "verbal" }),
      ).rejects.toMatchObject(blocked);
      const interview = {
        applicationId: app.id,
        roundName: "Client round",
        mode: "video" as const,
        startsAtLocal: new Date(Date.now() + 3 * DAY).toISOString().slice(0, 16),
        timezone: "Asia/Dubai",
        durationMinutes: 45,
        meetingUrl: "https://meet.example.com/watch",
      };
      await expect(recruitment.scheduleInterview(staffActor, interview)).rejects.toMatchObject(blocked);

      // The employer moves its own application: never blocked (and never told about the list).
      await recruitment.transitionApplication(app.id, "interview_scheduled", employer);
      await recruitment.transitionApplication(app.id, "selected", employer);
      const offer = await recruitment.createOffer(employer, { applicationId: app.id, jobTitle: "TIG Welder" });
      await expect(recruitment.issueOffer(staffActor, { offerId: offer.id, expiresAt: new Date(Date.now() + 7 * DAY) })).rejects.toMatchObject(blocked);

      const banner = await queries.watchForTarget(admin, { applicationId: app.id });
      expect(banner).toMatchObject({ kind: "flagged", subject: { kind: "candidate", id: ravi.candidateId }, blocked: true });

      // A candidate allowance lets every staff step through.
      await watch.allowDespiteFlag(admin, { organizationId: org.id, subject: "candidate", subjectId: ravi.candidateId, reason: "Checked with the worker" });
      await recruitment.issueOffer(staffActor, { offerId: offer.id, expiresAt: new Date(Date.now() + 7 * DAY) });
      expect(await recruitment.shareApplicationsWithEmployer(admin, [managed.id])).toEqual([{ id: managed.id, ok: true }]);
      await expect(recruitment.scheduleInterview(staffActor, { ...interview, applicationId: managed.id })).resolves.toMatchObject({ id: expect.any(String) });
    });

    it("blocks mobilisation steps forward, never holds or field updates", async () => {
      const org = await makeOrg("employer", `Mobilisation employer ${tag}`);
      const employer = recruitment.asEmployer(await employerContext(org));
      const job = await makeJob(org.id, { countryCode: "AE", isOverseas: true });
      const sita = await makeCandidate("Sita Watch");
      const app = await recruitment.createApplication(sita, { jobId: job.id, consentToShare: true });
      await recruitment.transitionApplication(app.id, "selected", employer);
      const offer = await recruitment.createOffer(employer, { applicationId: app.id, jobTitle: "Pipe Welder", salaryMinor: 300000, salaryCurrency: "AED", salaryPeriod: "month", countryCode: "AE" });
      await recruitment.issueOffer(employer, { offerId: offer.id, expiresAt: new Date(Date.now() + 7 * DAY) });
      const accepted = await recruitment.respondToOffer(sita, { offerId: offer.id, response: "accept" });
      const mobilisationId = accepted.mobilisationId!;
      expect(mobilisationId).toBeTruthy();
      await flag(org.id, "do_not_send");

      const ready = { emigrationClearanceStatus: "granted", visaStatus: "issued", medicalStatus: "fit", travelDate: "2030-01-05" } as const;
      await expect(recruitment.updateMobilisation(admin, { mobilisationId, ...ready, status: "travel_booked" })).rejects.toMatchObject(blocked);
      await recruitment.updateMobilisation(admin, { mobilisationId, notes: "Waiting for the employer to pay arrears." });
      await recruitment.updateMobilisation(admin, { mobilisationId, status: "on_hold", statusReason: "Employer on the watch list" });
      const [record] = await db.select({ status: s.mobilisationRecords.status, notes: s.mobilisationRecords.notes }).from(s.mobilisationRecords).where(eq(s.mobilisationRecords.id, mobilisationId));
      expect(record).toMatchObject({ status: "on_hold", notes: "Waiting for the employer to pay arrears." });

      await watch.allowDespiteFlag(admin, { organizationId: org.id, subject: "candidate", subjectId: sita.candidateId, reason: "Arrears paid" });
      await recruitment.updateMobilisation(admin, { mobilisationId, ...ready, status: "travel_booked" });
    });
  });

  // ---------------------------------------------------------------- (6) and (7) allowances and the switch
  describe("allowances and the switch", () => {
    it("needs a new allowance for a newer flag, and a removed allowance blocks again", async () => {
      const org = await makeOrg("employer", `Allowance employer ${tag}`);
      const job = await makeJob(org.id);
      const worker = await makeCandidate("Allowed Watch");
      await recruitment.createApplication(worker, { jobId: job.id, consentToShare: true });
      const subject = { candidateId: worker.candidateId };
      const allow = () => watch.allowDespiteFlag(admin, { organizationId: org.id, subject: "candidate", subjectId: worker.candidateId, reason: "Checked" });

      await assertCanSendWorkers(org.id, subject);
      await flag(org.id, "do_not_send");
      await expect(assertCanSendWorkers(org.id, subject)).rejects.toMatchObject(blocked);
      await expect(allow()).resolves.toEqual({ allowed: 1 });
      await expect(allow()).resolves.toEqual({ allowed: 0 });
      await assertCanSendWorkers(org.id, subject);

      await flag(org.id, "do_not_send", { reason: "unsafe_work" });
      const error = await assertCanSendWorkers(org.id, subject).then(
        () => null,
        (e: unknown) => e as Error,
      );
      expect(error).toMatchObject(blocked);
      expect(error!.message).toContain("Unsafe work");
      expect(error!.message).not.toContain("Unpaid wages");
      expect(error!.message).not.toContain(DETAILS);
      await expect(allow()).resolves.toEqual({ allowed: 1 });
      await assertCanSendWorkers(org.id, subject);

      await expect(watch.removeAllowance(admin, { organizationId: org.id, subject: "candidate", subjectId: worker.candidateId })).resolves.toEqual({ removed: 2 });
      await expect(assertCanSendWorkers(org.id, subject)).rejects.toMatchObject(blocked);
      await expect(watch.removeAllowance(admin, { organizationId: org.id, subject: "candidate", subjectId: worker.candidateId })).rejects.toMatchObject({ code: "not_found" });
      const live = await db.select().from(s.employerWatchAllowances).where(eq(s.employerWatchAllowances.candidateId, worker.candidateId));
      expect(live).toHaveLength(2);
      expect(live.every((a) => a.revokedAt !== null)).toBe(true);
    });

    it("lets staff add new workers to the jobs of an allowed requirement, and names only the overrides that exist", async () => {
      const org = await makeOrg("employer", `Assign employer ${tag}`);
      const requirement = await employerRequirement(await employerContext(org));
      const requirementJob = await makeJob(org.id, { requirementId: requirement.id });
      const plainJob = await makeJob(org.id);
      const worker = await makeCandidate("New Watch");
      const other = await makeCandidate("Other Watch");
      await flag(org.id, "do_not_send");
      const assign = (jobId: string, candidateId: string) => recruitment.createApplication(staffActor, { jobId, candidateId, consentConfirmed: true, consentMethod: "verbal" });
      const errorOf = (attempt: Promise<unknown>) =>
        attempt.then(
          () => null,
          (e: unknown) => e as Error,
        );

      const onRequirementJob = await errorOf(assign(requirementJob.id, worker.candidateId));
      expect(onRequirementJob).toMatchObject(blocked);
      expect(onRequirementJob!.message).toContain("allow the job's requirement on its page");
      const onPlainJob = await errorOf(assign(plainJob.id, worker.candidateId));
      expect(onPlainJob).toMatchObject(blocked);
      expect(onPlainJob!.message).not.toContain("requirement");
      expect(onPlainJob!.message).not.toContain(DETAILS);

      await watch.allowDespiteFlag(admin, { organizationId: org.id, subject: "requirement", subjectId: requirement.id, reason: "New site checked" });
      const app = await assign(requirementJob.id, worker.candidateId);
      await expect(assign(plainJob.id, other.candidateId)).rejects.toMatchObject(blocked);
      // The requirement allowance only lets workers be added: moving one forward needs that worker's own allowance.
      await recruitment.transitionApplication(app.id, "shortlisted", staffActor);
      await expect(recruitment.transitionApplication(app.id, "interview_scheduled", staffActor)).rejects.toMatchObject(blocked);

      // Allowed on the application they now have, the worker can join the employer's other jobs and move forward.
      await watch.allowDespiteFlag(admin, { organizationId: org.id, subject: "candidate", subjectId: worker.candidateId, reason: "Checked with the worker" });
      await assign(plainJob.id, worker.candidateId);
      await recruitment.transitionApplication(app.id, "interview_scheduled", staffActor);
    });

    it("lets everything through and hides badges while the switch is off", async () => {
      const org = await makeOrg("employer", `Switch employer ${tag}`);
      await flag(org.id, "do_not_send");
      const cvId = await makeCv(org.id);
      await setFeatureFlag("ops.employer_watch", false, null);
      try {
        await assertCanSendWorkers(org.id, { cvSubmissionId: cvId });
        await cvSvc.setCvSubmissionStatus(caseworker, { id: cvId, status: "ticket" });
        expect((await queries.watchLevelsFor(admin, [org.id])).size).toBe(0);
      } finally {
        await setFeatureFlag("ops.employer_watch", true, null);
      }
      expect((await queries.watchLevelsFor(admin, [org.id])).get(org.id)).toBe("do_not_send");
    });
  });

  // ---------------------------------------------------------------- (8) allowance refusals
  describe("allowDespiteFlag", () => {
    it("refuses subjects that are not the employer's, employers without a Do not send flag and staff without orgs.manage", async () => {
      const org = await makeOrg("employer", `Refusal employer ${tag}`);
      const other = await makeOrg("employer", `Refusal other ${tag}`);
      const otherCtx = await employerContext(other);
      await flag(org.id, "do_not_send");
      const stranger = await makeCandidate("Stranger Watch");
      const elsewhereCv = await makeCv(other.id);
      const othersRequirement = await employerRequirement(otherCtx);
      const allow = (subject: "requirement" | "candidate" | "cv_submission", subjectId: string, ctx = admin, organizationId = org.id) =>
        watch.allowDespiteFlag(ctx, { organizationId, subject, subjectId, reason: "Because" });

      await expect(allow("candidate", stranger.candidateId)).rejects.toMatchObject({ code: "not_found" });
      await expect(allow("cv_submission", elsewhereCv)).rejects.toMatchObject({ code: "not_found" });
      await expect(allow("requirement", othersRequirement.id)).rejects.toMatchObject({ code: "not_found" });
      await expect(allow("cv_submission", elsewhereCv, admin, other.id)).rejects.toMatchObject({ code: "no_flag" });
      await expect(allow("cv_submission", await makeCv(org.id), caseworker)).rejects.toMatchObject({ code: "forbidden" });
      expect(await db.select().from(s.employerWatchAllowances).where(eq(s.employerWatchAllowances.cvSubmissionId, elsewhereCv))).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------- (9) banners
  describe("watchForTarget", () => {
    it("shows flags for linked records and only possible matches for typed names", async () => {
      const name = `${word()} ${word()} Steel`;
      const org = await makeOrg("employer", name);
      const { id } = await flag(org.id, "watch");
      const req = await employerRequirement(await employerContext(org));

      expect(await queries.watchForTarget(admin, { requirementId: req.id })).toMatchObject({
        kind: "flagged",
        level: "watch",
        organization: { id: org.id },
        subject: { kind: "requirement", id: req.id },
        blocked: false,
      });
      expect(await queries.watchForTarget(admin, { organizationId: org.id })).toMatchObject({ kind: "flagged", subject: null });
      expect(await queries.watchForTarget(admin, { employerName: name })).toMatchObject({ kind: "possible_match", matches: [{ id: org.id, level: "watch" }] });
      expect(await queries.watchForTarget(admin, { employerName: `Zephyr Quantum Bakery ${tag}x` })).toBeNull();
      expect(await queries.watchForTarget(admin, { employerName: "ab" })).toBeNull();

      await watch.clearEmployerFlag(admin, { flagId: id, reason: "Resolved" });
      expect(await queries.watchForTarget(admin, { requirementId: req.id })).toBeNull();
      expect(await queries.watchForTarget(admin, { employerName: name })).toBeNull();

      const notStaff = { ...admin, user: { ...admin.user, isStaff: false } };
      await flag(org.id, "do_not_send");
      expect(await queries.watchForTarget(notStaff, { organizationId: org.id })).toBeNull();
      expect((await queries.watchLevelsFor(notStaff, [org.id])).size).toBe(0);
    });
  });
});
