/**
 * Duplicate finder and merge for Applicants and CVs: pure rules (no server imports), shared by the service, the
 * queries and the compare view. See README.md.
 */
import type { CvMergeMatchField, CvMergeStatus } from "@/db/schema/cv-merges";
import type { Tone } from "@/components/shared/tones";

export const DUPLICATES_PATH = "/admin/duplicates";
export const DUPLICATE_MERGES_PATH = "/admin/duplicates/merges";

export function compareHref(a: string, b: string): string {
  return `${DUPLICATES_PATH}/compare?a=${a}&b=${b}`;
}

export function profileFlagHref(flagId: string): string {
  return `${DUPLICATES_PATH}/profiles/${flagId}`;
}

export const MATCH_LABELS: Record<CvMergeMatchField, string> = { phone: "Phone", email: "Email", passport: "Passport" };

export const MERGE_STATUS: Record<CvMergeStatus, { label: string; tone: Tone }> = {
  merged: { label: "Can be undone", tone: "warning" },
  undone: { label: "Undone", tone: "neutral" },
  final: { label: "Final", tone: "success" },
};

/** Digits of a phone number (E.164 "+91 98…" and "098…" style entries compare on the same digits). */
export function phoneDigits(phone: string | null | undefined): string {
  return (phone ?? "").replace(/\D/g, "");
}

/** Trimmed, lower-cased email, or null when blank. */
export function normaliseEmail(email: string | null | undefined): string | null {
  const value = (email ?? "").trim().toLowerCase();
  return value ? value : null;
}

export type MatchKeys = { phone: string | null; email: string | null; passportHash: string | null };

/** What two CVs have in common (passport: the blind index matched; numbers are never compared in clear). */
export function matchFields(a: MatchKeys, b: MatchKeys): CvMergeMatchField[] {
  const out: CvMergeMatchField[] = [];
  const pa = phoneDigits(a.phone);
  if (pa && pa === phoneDigits(b.phone)) out.push("phone");
  const ea = normaliseEmail(a.email);
  if (ea && ea === normaliseEmail(b.email)) out.push("email");
  if (a.passportHash && a.passportHash === b.passportHash) out.push("passport");
  return out;
}

export type MergeCandidate = { id: string; code: string; mergedIntoId: string | null };

/** Why two CVs cannot be merged, or null when they can. */
export function cannotMergeReason(kept: MergeCandidate, merged: MergeCandidate, matched: readonly CvMergeMatchField[]): string | null {
  if (kept.id === merged.id) return "Choose two different CVs.";
  if (merged.mergedIntoId) return `${merged.code} is already merged into another CV.`;
  if (kept.mergedIntoId) return `${kept.code} is merged into another CV. Merge into the CV it was combined with instead.`;
  if (!matched.length) return "These CVs do not share a phone number, an email or a passport.";
  return null;
}

/** Note the candidate sees on /status for the merged reference (fits candidate_note, 500 characters). */
export function mergedCandidateNote(keptCode: string): string {
  return `This reference was combined with ${keptCode}. Please use ${keptCode}.`;
}

export const STAFF_REMARKS_MAX = 4000;

/** The kept CV's staff remarks with the merged CV's remarks appended ("Merged from VSG-CV-x: ..."), capped. */
export function mergedRemarks(keptRemarks: string | null, mergedCode: string, mergedRemarksText: string | null): string | null {
  const other = (mergedRemarksText ?? "").trim();
  if (!other) return keptRemarks;
  const line = `Merged from ${mergedCode}: ${other}`;
  const own = (keptRemarks ?? "").trim();
  return (own ? `${own}\n\n${line}` : line).slice(0, STAFF_REMARKS_MAX);
}

/**
 * Fields a blank on the kept CV takes from the merged CV, in groups that move together (a passport number with its
 * last 4 and blind index; a requirement with its title; the three experience figures). Name, phone, trade, status,
 * stage history, consent and the candidate's note are always the kept CV's own. Keys are the Drizzle property names.
 */
export const FILL_GROUPS = [
  ["email"],
  ["preferredCountryCode"],
  ["hasPassport"],
  ["passportNumberEncrypted", "passportNumberLast4", "passportNumberHash"],
  ["passportExpiry"],
  ["experienceYears", "experienceAbroadYears", "experienceIndiaYears"],
  ["candidateNotes"],
  ["cvFileId"],
  ["requirementEntryId", "requirementTitle"],
  ["placedOrganizationId"],
  ["referralCode"],
  ["customAnswers"],
  ["branchId"],
] as const;

export type FillField = (typeof FILL_GROUPS)[number][number];
export type FillRow = { [K in FillField]: unknown };

function blank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

/**
 * The kept CV's fill: for each group that is blank on the kept CV and not on the merged CV, the merged CV's values.
 * Returns the values to set and the kept CV's previous values (for undo). A passport expiry is only taken when the
 * kept CV has no other passport number.
 */
export function planFill(kept: FillRow, merged: FillRow): { set: Partial<FillRow>; old: Partial<FillRow> } {
  const set: Partial<FillRow> = {};
  const old: Partial<FillRow> = {};
  for (const group of FILL_GROUPS) {
    if (!group.every((k) => blank(kept[k])) || group.every((k) => blank(merged[k]))) continue;
    if (group[0] === "passportExpiry" && kept.passportNumberHash && kept.passportNumberHash !== merged.passportNumberHash) continue;
    for (const k of group) {
      set[k] = merged[k];
      old[k] = kept[k] ?? null;
    }
  }
  return { set, old };
}

/**
 * Undo of the kept CV's fields: a field goes back to its value before the merge only while it still holds what the
 * merge wrote; a field staff changed since keeps the new value (listed in the audit metadata, never overwritten).
 */
export function planRestore(old: Record<string, unknown>, written: Record<string, unknown>, current: Record<string, unknown>): { restore: Record<string, unknown>; keptEdits: string[] } {
  const restore: Record<string, unknown> = {};
  const keptEdits: string[] = [];
  for (const [key, before] of Object.entries(old)) {
    if (sameValue(current[key], written[key])) restore[key] = before;
    else keptEdits.push(key);
  }
  return { restore, keptEdits };
}

export function sameValue(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) return new Date(a as Date).getTime() === new Date(b as Date).getTime();
  if (blank(a) && blank(b)) return true;
  if (typeof a === "object" || typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
  return a === b;
}

/** End of the undo window. */
export function undoUntil(now: Date, days: number): Date {
  return new Date(now.getTime() + Math.max(1, days) * 24 * 60 * 60 * 1000);
}

/** The two ids of a pair in a stable order (dismissals are one row per unordered pair). */
export function orderedPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}
