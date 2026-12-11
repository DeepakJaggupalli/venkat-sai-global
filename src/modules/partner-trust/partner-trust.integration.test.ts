/**
 * Integration tests for "Sourcing partner trust" (ops.partner_trust) against an ISOLATED database:
 *   node scripts/test-db.mjs vsg_test_partner_trust
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_partner_trust npx vitest run --project integration src/modules/partner-trust
 *   node scripts/test-db.mjs vsg_test_partner_trust --drop
 * Skipped unless DATABASE_URL points at a vsg_test_* database.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enabled = /vsg_test_/.test(process.env.DATABASE_URL ?? "");

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false, set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers({ host: "localhost:3000" }),
}));

describe.skipIf(!enabled)("sourcing partner trust (PostgreSQL)", async () => {
  if (!enabled) {
    it("needs DATABASE_URL pointing to a vsg_test_* database", () => undefined);
    return;
  }

  const { asc, eq } = await import("drizzle-orm");
  const { db, pool } = await import("@/db");
  const s = await import("@/db/schema");
  const { setFeatureFlag } = await import("@/modules/settings");
  const { createCandidate, createUser, markOrganizationVerified, memberContext, seedReferenceData, staffContext, tasksSince, templateRoleId } = await import("@/modules/organizations/testing");
  const { seedDefaultWorkflow } = await import("@/modules/recruitment/seed");
  const recruitment = await import("@/modules/recruitment/service");
  const staffCheck = await import("@/modules/staff-check/service");
  const { fraudReportSchema, staffVerificationFormSchema } = await import("@/modules/staff-check/schemas");
  const { officeContacts } = await import("@/modules/staff-check/queries");
  const service = await import("./service");
  const queries = await import("./queries");
  const { PARTNER_CONDUCT } = await import("./conduct");
  const { partnerCheckEntryFormSchema } = await import("./schemas");
  type StaffContext = import("@/modules/identity/authz").StaffContext;
  type OrgContext = import("@/modules/identity/authz").OrgContext<"recruitment_partner">;
  type Org = typeof s.organizations.$inferSelect;

  const run = randomUUID().slice(0, 8);
  const page = { page: 1, pageSize: 50, offset: 0 };
  const phone = () => `+9198${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  const partnerId = () => `VSP${randomUUID().replace(/-/g, "").slice(0, 9).toUpperCase()}`;
  const email = () => `agent-${randomUUID().slice(0, 8)}@vsg-test.invalid`;
  const evidence = { ipHash: null, userAgent: "integration test" };

  let admin: StaffContext;
  let viewer: StaffContext;
  let employer: Org;
  let jobId: string;

  beforeAll(async () => {
    await seedReferenceData();
    await seedDefaultWorkflow();
    await setFeatureFlag("ops.partner_trust", true, null);
    await setFeatureFlag("site.staff_check", true, null);
    admin = staffContext(await createUser({ isStaff: true, displayName: "Partner trust admin" }));
    viewer = staffContext(await createUser({ isStaff: true, displayName: "Partner trust viewer" }), ["partners.view"]);
    [employer] = await db.insert(s.organizations).values({ type: "employer", name: `Trust Employer ${run}`, slug: `trust-employer-${run}`, status: "verified" }).returning();
    const [job] = await db
      .insert(s.jobs)
      .values({ code: `VSG-JOB-PT${run}`, slug: `trust-welder-${run}`, title: "Trust Pipe Welder", status: "published", publishedAt: new Date(), countryCode: "IN", organizationId: employer!.id })
      .returning();
    jobId = job!.id;
  });

  afterAll(async () => {
    await setFeatureFlag("ops.partner_trust", true, null);
    await setFeatureFlag("site.staff_check", true, null);
    await pool.end();
  });

  /** A verified recruitment partner with an owner member (a real membership, so member counts include them). */
  async function makePartner(name: string): Promise<{ org: Org; owner: OrgContext }> {
    const slug = `${name.toLowerCase().replace(/\W+/g, "-")}-${randomUUID().slice(0, 8)}`;
    const [org] = await db.insert(s.organizations).values({ type: "recruitment_partner", name, slug, status: "pending" }).returning();
    await markOrganizationVerified(org!.id);
    const user = await createUser({ displayName: `${name} owner` });
    await db.insert(s.organizationMembers).values({ organizationId: org!.id, userId: user.id, roleId: await templateRoleId("recruitment_partner", "owner"), status: "active" });
    return { org: (await db.select().from(s.organizations).where(eq(s.organizations.id, org!.id)))[0]!, owner: await memberContext<"recruitment_partner">(user, org!.id) };
  }

  async function listPartner(org: Org, values: { phones?: string; emails?: string; partnerIds?: string } = {}) {
    const input = partnerCheckEntryFormSchema.parse({ organizationId: org.id, publicName: org.name, publicArea: "Srikakulam", consentConfirmed: "on", ...values });
    return service.savePartnerCheckEntry(admin, input);
  }

  const check = (query: string) => staffCheck.checkStaffIdentifier(query, { ipHash: null });
  const report = (input: Record<string, unknown>) => fraudReportSchema.parse({ kind: "partner_asked_money", paidMoney: "no", details: "The agent asked me for money for the visa.", ...input });
  const ticketByCode = async (code: string) => (await db.select().from(s.supportTickets).where(eq(s.supportTickets.code, code)))[0]!;
  const internalNotes = async (ticketId: string) =>
    (await db.select().from(s.ticketMessages).where(eq(s.ticketMessages.ticketId, ticketId)).orderBy(asc(s.ticketMessages.createdAt))).filter((m) => m.isInternal).map((m) => m.body);

  async function assign(org: Org) {
    const [assignment] = await db.insert(s.partnerAssignments).values({ partnerOrganizationId: org.id, jobId, status: "active" }).returning();
    return assignment!;
  }

  /** A candidate the partner sourced (partners may submit only candidates they sourced or submitted before). */
  async function sourcedCandidate(org: Org, name: string) {
    const c = await createCandidate(await createUser({ displayName: name }));
    await db.update(s.candidateProfiles).set({ sourcedByPartnerOrgId: org.id }).where(eq(s.candidateProfiles.id, c.candidateId));
    return c;
  }

  // ---------------------------------------------------------------- public check

  it("confirms a listed, verified partner by phone, email or partner ID, and nothing else", async () => {
    const { org } = await makePartner(`Sri Sai Manpower ${run}`);
    const values = { phone: phone(), email: email(), partnerId: partnerId() };
    await listPartner(org, { phones: values.phone, emails: values.email.toUpperCase(), partnerIds: values.partnerId.toLowerCase() });

    expect(await check(values.phone.replace("+91", "0"))).toEqual({ status: "partner", name: org.name, area: "Srikakulam", matchedBy: "phone" });
    expect(await check(values.email)).toMatchObject({ status: "partner", matchedBy: "email" });
    expect(await check(values.partnerId)).toMatchObject({ status: "partner", matchedBy: "partner_id" });
    expect(await check(phone())).toEqual({ status: "not_found" });
  });

  it("answers not found for hidden, suspended, expired or deleted partners and while the switch is off", async () => {
    const { org } = await makePartner(`Hidden Agency ${run}`);
    const number = phone();
    const entry = await listPartner(org, { phones: number });
    expect(await check(number)).toMatchObject({ status: "partner" });

    await service.setPartnerCheckListed(admin, entry.id, false);
    expect(await check(number)).toEqual({ status: "not_found" });
    await service.setPartnerCheckListed(admin, entry.id, true);

    await db.update(s.organizations).set({ status: "suspended" }).where(eq(s.organizations.id, org.id));
    expect(await check(number)).toEqual({ status: "not_found" });
    await markOrganizationVerified(org.id, new Date(Date.now() - 60_000));
    expect(await check(number)).toEqual({ status: "not_found" });
    await markOrganizationVerified(org.id);
    await db.update(s.organizations).set({ deletedAt: new Date() }).where(eq(s.organizations.id, org.id));
    expect(await check(number)).toEqual({ status: "not_found" });
    await db.update(s.organizations).set({ deletedAt: null }).where(eq(s.organizations.id, org.id));
    expect(await check(number)).toMatchObject({ status: "partner" });

    await setFeatureFlag("ops.partner_trust", false, null);
    try {
      expect(await check(number)).toEqual({ status: "not_found" });
    } finally {
      await setFeatureFlag("ops.partner_trust", true, null);
    }
  });

  it("keeps staff, office and partner contacts apart", async () => {
    const { org } = await makePartner(`Apart Agency ${run}`);
    const { org: other } = await makePartner(`Other Agency ${run}`);
    const number = phone();
    await listPartner(org, { phones: number });

    // Another partner cannot use it, and neither can a team member.
    await expect(listPartner(other, { phones: number })).rejects.toMatchObject({ fieldErrors: { phones: [expect.stringContaining("already confirms the partner")] } });
    const member = await createUser({ isStaff: true, displayName: "Listed staff member" });
    const staffInput = staffVerificationFormSchema.parse({ userId: member.id, publicName: "Ravi", publicRole: "Coordinator", phones: number, consentConfirmed: "on" });
    await expect(staffCheck.saveStaffVerification(admin, staffInput)).rejects.toMatchObject({ fieldErrors: { phones: [expect.stringContaining("sourcing partner")] } });

    // A team member's number cannot be added to a partner.
    const staffNumber = phone();
    await staffCheck.saveStaffVerification(admin, staffVerificationFormSchema.parse({ userId: member.id, publicName: "Ravi", publicRole: "Coordinator", phones: staffNumber, consentConfirmed: "on" }));
    await expect(listPartner(other, { phones: staffNumber })).rejects.toMatchObject({ fieldErrors: { phones: [expect.stringContaining("Verify our staff")] } });
    expect(await check(staffNumber)).toMatchObject({ status: "staff" });

    const office = await officeContacts();
    if (office.phones[0]) {
      await expect(listPartner(other, { phones: office.phones[0].e164 })).rejects.toMatchObject({ fieldErrors: { phones: [expect.stringContaining("office phone number")] } });
    }

    // Only one entry per partner; adding needs partners.manage.
    await expect(listPartner(org, { phones: phone() })).rejects.toMatchObject({ fieldErrors: { organizationId: ["Already on the public check"] } });
    const input = partnerCheckEntryFormSchema.parse({ organizationId: other.id, publicName: other.name, phones: phone(), consentConfirmed: "on" });
    await expect(service.savePartnerCheckEntry(viewer, input)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("edits, hides and removes an entry, and shows it on the trust list", async () => {
    const { org } = await makePartner(`Edit Agency ${run}`);
    const entry = await listPartner(org, { phones: phone() });
    const newId = partnerId();
    await service.savePartnerCheckEntry(admin, partnerCheckEntryFormSchema.parse({ id: entry.id, publicName: "Edited Agency", partnerIds: newId }));
    // A read-only viewer member cannot submit, so never has to accept the code and is not counted.
    const readOnly = await createUser({ displayName: "Edit Agency viewer" });
    await db.insert(s.organizationMembers).values({ organizationId: org.id, userId: readOnly.id, roleId: await templateRoleId("recruitment_partner", "viewer"), status: "active" });
    const detail = await queries.getPartnerTrust(viewer, org.id);
    expect(detail?.entry).toMatchObject({ publicName: "Edited Agency", identifiers: { phone: [], email: [], partner_id: [newId] } });
    expect(detail).toMatchObject({ checkState: "shown", identifierCount: 1, submittingMembers: 1, conductAccepted: 0 });

    await service.setPartnerCheckListed(admin, entry.id, false);
    const hidden = await queries.listPartnerTrustRows(viewer, { state: "hidden" });
    expect(hidden.map((r) => r.organizationId)).toContain(org.id);

    await service.removePartnerCheckEntry(admin, entry.id);
    expect((await queries.getPartnerTrust(viewer, org.id))?.entry).toBeNull();
    expect((await queries.listPartnerTrustRows(viewer, { state: "none" })).map((r) => r.organizationId)).toContain(org.id);
    await expect(queries.listPartnerTrustRows(staffContext(await createUser({ isStaff: true }), ["users.view"]))).rejects.toMatchObject({ code: "forbidden" });
  });

  // ---------------------------------------------------------------- code of conduct and the submit gate

  it("records the conduct acceptance once per version and gates partner submissions", async () => {
    const { org, owner } = await makePartner(`Conduct Agency ${run}`);
    const assignment = await assign(org);
    const candidate = await sourcedCandidate(org, "Gate Candidate");
    const submit = () => recruitment.submitCandidateByPartner(owner, assignment.id, { candidate: { kind: "existing", candidateId: candidate.candidateId }, consent: { attested: true, method: "written" } });

    await expect(submit()).rejects.toMatchObject({ code: "conduct_not_accepted" });
    expect((await queries.getConductStatus(owner)).accepted).toBeNull();

    await expect(service.acceptPartnerConduct(owner, { version: "2000.1", acceptedByName: "Owner" }, evidence)).rejects.toMatchObject({ code: "conduct_changed" });
    expect(await service.acceptPartnerConduct(owner, { version: PARTNER_CONDUCT.version, acceptedByName: "  Conduct Owner " }, evidence)).toEqual({ recorded: true });
    expect(await service.acceptPartnerConduct(owner, { version: PARTNER_CONDUCT.version, acceptedByName: "Conduct Owner" }, evidence)).toEqual({ recorded: false });
    const [row] = await db.select().from(s.partnerConductAcceptances).where(eq(s.partnerConductAcceptances.organizationId, org.id));
    expect(row).toMatchObject({ userId: owner.user.id, version: PARTNER_CONDUCT.version, acceptedByName: "Conduct Owner", userAgent: "integration test" });
    expect(row!.textSha256).toMatch(/^[0-9a-f]{64}$/);
    expect((await queries.getConductStatus(owner)).accepted).toMatchObject({ acceptedByName: "Conduct Owner" });
    expect((await queries.listConductAcceptances(viewer, org.id)).map((a) => [a.acceptedByName, a.current])).toEqual([["Conduct Owner", true]]);

    const result = await submit();
    expect(result.submissionId).toBeTruthy();
    expect((await queries.getPartnerTrust(viewer, org.id))).toMatchObject({ conductAccepted: 1, referred: 1 });

    // A second member has not accepted; with the switch off the gate is open.
    const second = await createUser({ displayName: "Second member" });
    await db.insert(s.organizationMembers).values({ organizationId: org.id, userId: second.id, roleId: await templateRoleId("recruitment_partner", "owner"), status: "active" });
    const secondCtx = await memberContext<"recruitment_partner">(second, org.id);
    const other = await sourcedCandidate(org, "Gate Candidate Two");
    const submitSecond = () => recruitment.submitCandidateByPartner(secondCtx, assignment.id, { candidate: { kind: "existing", candidateId: other.candidateId }, consent: { attested: true, method: "written" } });
    await expect(submitSecond()).rejects.toMatchObject({ code: "conduct_not_accepted" });
    await setFeatureFlag("ops.partner_trust", false, null);
    try {
      expect((await submitSecond()).submissionId).toBeTruthy();
    } finally {
      await setFeatureFlag("ops.partner_trust", true, null);
    }
  });

  // ---------------------------------------------------------------- money reports

  it("links a report to a partner the signed-in candidate chose, with a staff-only note and a staff notification", async () => {
    const { org, owner } = await makePartner(`Money Agency ${run}`);
    await service.acceptPartnerConduct(owner, { version: PARTNER_CONDUCT.version, acceptedByName: "Money Owner" }, evidence);
    const assignment = await assign(org);
    const candidate = await sourcedCandidate(org, "Reporting Candidate");
    await recruitment.submitCandidateByPartner(owner, assignment.id, { candidate: { kind: "existing", candidateId: candidate.candidateId }, consent: { attested: true, method: "written" } });

    expect(await queries.listReporterPartners(candidate.user)).toEqual([{ organizationId: org.id, name: org.name }]);

    const since = new Date();
    const { code } = await staffCheck.submitFraudReport(report({ partnerOrganizationId: org.id, paidMoney: "yes" }), null, { ipHash: null, user: candidate.user });
    const ticket = await ticketByCode(code!);
    expect(ticket).toMatchObject({ category: "fraud_report", priority: "urgent", relatedType: "organization", relatedId: org.id, organizationId: null });
    expect(ticket.subject).not.toContain(org.name);
    const notes = await internalNotes(ticket.id);
    expect(notes.join("\n")).toContain(`The reporter chose ${org.name}`);
    expect(notes.join("\n")).toContain("This partner is not on the public check.");
    const jobs = await tasksSince(since, "notifications.dispatch_staff");
    expect(jobs.some((j) => j.payload.event === "partner_trust.money_reported" && j.payload.permission === "partners.manage")).toBe(true);

    const complaints = await queries.listPartnerComplaints(viewer, org.id);
    expect(complaints.map((c) => [c.code, c.moneyReport])).toEqual([[code, true]]);
    expect(await queries.getPartnerTrust(viewer, org.id)).toMatchObject({ moneyReports: 1, openMoneyReports: 1, complaints: 0 });

    // A partner that never submitted this candidate cannot be chosen, and guests cannot choose.
    const { org: stranger } = await makePartner(`Stranger Agency ${run}`);
    await expect(staffCheck.submitFraudReport(report({ partnerOrganizationId: stranger.id }), null, { ipHash: null, user: candidate.user })).rejects.toMatchObject({
      fieldErrors: { partnerOrganizationId: ["Choose a partner from the list"] },
    });
    await expect(staffCheck.submitFraudReport(report({ partnerOrganizationId: org.id }), null, { ipHash: null, user: null })).rejects.toMatchObject({
      fieldErrors: { partnerOrganizationId: ["Choose a partner from the list"] },
    });
    // A partner can be chosen only on the partner money kind.
    await expect(staffCheck.submitFraudReport(report({ kind: "other", partnerOrganizationId: org.id }), null, { ipHash: null, user: candidate.user })).rejects.toMatchObject({
      fieldErrors: { partnerOrganizationId: ["Choose a partner from the list"] },
    });
  });

  it("does not link a report that is not about a money demand, even when the contact used is a partner's", async () => {
    const { org } = await makePartner(`Copied Agency ${run}`);
    const address = email();
    await listPartner(org, { emails: address });
    const since = new Date();
    const { code } = await staffCheck.submitFraudReport(report({ kind: "fake_website", suspect: address }), null, { ipHash: null, user: null });
    const ticket = await ticketByCode(code!);
    expect(ticket).toMatchObject({ category: "fraud_report", relatedType: null, relatedId: null });
    expect((await internalNotes(ticket.id)).join("\n")).not.toContain(org.name);
    const jobs = await tasksSince(since, "notifications.dispatch_staff");
    expect(jobs.some((j) => j.payload.event === "partner_trust.money_reported")).toBe(false);
    expect(await queries.getPartnerTrust(viewer, org.id)).toMatchObject({ moneyReports: 0, openMoneyReports: 0 });
  });

  it("links a guest's report by the number used, even for a hidden partner, without naming it to the reporter", async () => {
    const { org } = await makePartner(`Number Agency ${run}`);
    const number = phone();
    const entry = await listPartner(org, { phones: number });
    await service.setPartnerCheckListed(admin, entry.id, false);
    const { code } = await staffCheck.submitFraudReport(report({ kind: "asked_money", suspect: number }), null, { ipHash: null, user: null });
    const ticket = await ticketByCode(code!);
    expect(ticket).toMatchObject({ priority: "high", relatedType: "organization", relatedId: org.id, subject: `Fake job report: ${number}` });
    const notes = (await internalNotes(ticket.id)).join("\n");
    expect(notes).toContain(`belongs to ${org.name}, a sourcing partner`);
    expect(notes).toContain("hidden from the public check");

    await setFeatureFlag("ops.partner_trust", false, null);
    try {
      const off = await ticketByCode((await staffCheck.submitFraudReport(report({ kind: "asked_money", suspect: number }), null, { ipHash: null, user: null })).code!);
      expect(off.relatedId).toBeNull();
    } finally {
      await setFeatureFlag("ops.partner_trust", true, null);
    }
  });

  // ---------------------------------------------------------------- referred candidates

  it("lists referred candidates with outcomes, and names only for staff who may see candidates", async () => {
    const { org, owner } = await makePartner(`Referral Agency ${run}`);
    await service.acceptPartnerConduct(owner, { version: PARTNER_CONDUCT.version, acceptedByName: "Referral Owner" }, evidence);
    const assignment = await assign(org);
    const submitNew = async (name: string) => {
      const c = await sourcedCandidate(org, name);
      const r = await recruitment.submitCandidateByPartner(owner, assignment.id, { candidate: { kind: "existing", candidateId: c.candidateId }, consent: { attested: true, method: "written" } });
      return r.submissionId;
    };
    const waiting = await submitNew("Waiting Candidate");
    const withdrawn = await submitNew("Withdrawn Candidate");
    await recruitment.withdrawPartnerSubmission(owner, withdrawn);
    const applied = await submitNew("Applied Candidate");
    await recruitment.acceptPartnerSubmission(admin, { submissionId: applied });
    const hired = await submitNew("Hired Candidate");
    const { applicationId } = await recruitment.acceptPartnerSubmission(admin, { submissionId: hired });
    await db.update(s.applications).set({ status: "hired", hiredAt: new Date() }).where(eq(s.applications.id, applicationId));

    const all = await queries.listPartnerReferrals(viewer, org.id, {}, page);
    expect(all.total).toBe(4);
    expect(Object.fromEntries(all.rows.map((r) => [r.submissionId, r.outcome]))).toEqual({ [waiting]: "submitted", [withdrawn]: "withdrawn", [applied]: "applied", [hired]: "selected" });
    expect(all.funnel).toEqual({ referred: 3, applied: 2, interviewed: 1, selected: 1, departed: 0 });
    expect(all.rows.every((r) => r.candidateName === null && r.jobTitle === "Trust Pipe Welder")).toBe(true);

    const named = await queries.listPartnerReferrals(admin, org.id, { outcome: "selected" }, page);
    expect(named.rows.map((r) => r.candidateName)).toEqual(["Hired Candidate"]);
    expect(named.counts).toMatchObject({ submitted: 1, withdrawn: 1, applied: 1, selected: 1 });
  });
});
