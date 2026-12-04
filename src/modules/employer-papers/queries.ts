import "server-only";

import { asc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { employerPapers, files, users } from "@/db/schema";
import type { EmployerPaperAttestationStatus, EmployerPaperKind } from "@/db/schema/employer-papers";
import { ActionError } from "@/lib/actions";
import { env } from "@/lib/env";
import { fileUrl } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { todayInZone } from "@/modules/training/rules";

import { EMPLOYER_PAPER_KIND_VALUES, PAPER_EXPECTED_STATUSES, WARNING_DAYS } from "./constants";
import { paperExpiry, papersExpected, summarisePapers, type PaperExpiry, type PaperRequirementRef, type PaperSummary } from "./rules";

/**
 * Employer papers for staff: the card on /admin/requirements/[id] and the "Papers" column on /admin/requirements.
 * Both need requirements.view. File links go through the access-checked /api/v1/files route (reads are logged there).
 */

export type PaperScan = "ok" | "pending" | "failed";

export type EmployerPaperView = {
  id: string;
  kind: EmployerPaperKind;
  title: string | null;
  referenceNumber: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  attestationStatus: EmployerPaperAttestationStatus;
  attestedOn: string | null;
  /** Staff only. */
  notes: string | null;
  uploadedByName: string | null;
  file: { name: string; mimeType: string; sizeBytes: number | null; uploadedAt: Date };
  /** Authorised URL (null until the file passed the security check). */
  url: string | null;
  scan: PaperScan;
  expiry: PaperExpiry;
};

export type EmployerPapersPanel = {
  papers: EmployerPaperView[];
  summary: PaperSummary;
  expected: boolean;
  /** In delivery but no work country recorded, so missing papers cannot be flagged. */
  countryUnknown: boolean;
  warningDays: number;
};

function viewOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, "requirements.view")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** Today in the business time zone (env DEFAULT_TIMEZONE, India time by default). */
export function businessToday(now: Date = new Date()): string {
  return todayInZone(env().DEFAULT_TIMEZONE, now);
}

/** Settings, Recruitment: papers expiring within this many days count as expiring (1 to 180; 30 by default). */
export async function employerPaperWarningDays(): Promise<number> {
  const v = Number(await getSetting("employer_papers.expiry_warning_days").catch(() => WARNING_DAYS.default));
  return Number.isInteger(v) && v >= WARNING_DAYS.min && v <= WARNING_DAYS.max ? v : WARNING_DAYS.default;
}

async function homeCountry(): Promise<string> {
  const v = await getSetting("platform.home_country").catch(() => "IN");
  return typeof v === "string" && v.trim() ? v : "IN";
}

const KIND_ORDER = new Map(EMPLOYER_PAPER_KIND_VALUES.map((k, i) => [k, i]));

export async function getEmployerPapersPanel(ctx: StaffContext, ref: PaperRequirementRef): Promise<EmployerPapersPanel> {
  viewOnly(ctx);
  const [rows, warningDays, home] = await Promise.all([
    db
      .select({ p: employerPapers, file: files, uploadedByName: users.displayName })
      .from(employerPapers)
      .innerJoin(files, eq(files.id, employerPapers.fileId))
      .leftJoin(users, eq(users.id, employerPapers.uploadedByUserId))
      .where(eq(employerPapers.requirementId, ref.id))
      .orderBy(asc(employerPapers.createdAt), asc(employerPapers.id)),
    employerPaperWarningDays(),
    homeCountry(),
  ]);
  const today = businessToday();
  const expected = papersExpected(ref, home);
  const papers = rows
    .map(({ p, file, uploadedByName }): EmployerPaperView => {
      const scan: PaperScan = file.scanStatus === "infected" ? "failed" : file.scanStatus === "pending" || file.scanStatus === "error" ? "pending" : "ok";
      return {
        id: p.id,
        kind: p.kind,
        title: p.title,
        referenceNumber: p.referenceNumber,
        issuedOn: p.issuedOn,
        expiresOn: p.expiresOn,
        attestationStatus: p.attestationStatus,
        attestedOn: p.attestedOn,
        notes: p.notes,
        uploadedByName,
        file: { name: file.originalName, mimeType: file.mimeType, sizeBytes: file.sizeBytes, uploadedAt: file.createdAt },
        url: scan === "ok" ? fileUrl(file) : null,
        scan,
        expiry: paperExpiry(p.expiresOn, today, warningDays),
      };
    })
    // Stable sort keeps the creation order within each kind.
    .sort((a, b) => (KIND_ORDER.get(a.kind) ?? 0) - (KIND_ORDER.get(b.kind) ?? 0));
  return {
    papers,
    summary: summarisePapers(papers, { expected, today, warningDays }),
    expected,
    countryUnknown: PAPER_EXPECTED_STATUSES.includes(ref.status) && !ref.countryCode?.trim(),
    warningDays,
  };
}

/** One summary per requirement on the page (one query for all of them). */
export async function requirementPaperSummaries(ctx: StaffContext, refs: readonly PaperRequirementRef[]): Promise<Map<string, PaperSummary>> {
  viewOnly(ctx);
  const out = new Map<string, PaperSummary>();
  if (!refs.length) return out;
  const [rows, warningDays, home] = await Promise.all([
    db
      .select({ requirementId: employerPapers.requirementId, kind: employerPapers.kind, expiresOn: employerPapers.expiresOn, attestationStatus: employerPapers.attestationStatus })
      .from(employerPapers)
      .where(inArray(employerPapers.requirementId, refs.map((r) => r.id))),
    employerPaperWarningDays(),
    homeCountry(),
  ]);
  const today = businessToday();
  const byRequirement = new Map<string, typeof rows>();
  for (const r of rows) byRequirement.set(r.requirementId, [...(byRequirement.get(r.requirementId) ?? []), r]);
  for (const ref of refs) out.set(ref.id, summarisePapers(byRequirement.get(ref.id) ?? [], { expected: papersExpected(ref, home), today, warningDays }));
  return out;
}
