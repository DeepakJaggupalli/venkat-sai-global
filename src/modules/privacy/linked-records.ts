import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { candidateProfiles, cvSubmissions, users } from "@/db/schema";

/**
 * The People Portal linking rule for a person's own records, shared by `deletionHolds` (holds.ts) and the export
 * extras (export-more.ts): their account, their candidate profile, and website CVs with their phone number ONLY once
 * that number is verified. Read-only; null when the account does not exist. Callers authorise.
 */
export type LinkedRecords = { userId: string; phone: string | null; candidateId: string | null; cvIds: string[] };

/** Website CVs read per person (a person has a handful; the cap keeps one read small). */
const CV_LIMIT = 200;

export async function linkedRecords(userId: string): Promise<LinkedRecords | null> {
  const [user] = await db.select({ phone: users.phone, phoneVerifiedAt: users.phoneVerifiedAt }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return null;
  const phone = user.phone && user.phoneVerifiedAt ? user.phone : null;
  const [[candidate], cvRows] = await Promise.all([
    db.select({ id: candidateProfiles.id }).from(candidateProfiles).where(eq(candidateProfiles.userId, userId)).limit(1),
    phone ? db.select({ id: cvSubmissions.id }).from(cvSubmissions).where(eq(cvSubmissions.phone, phone)).limit(CV_LIMIT) : Promise.resolve([]),
  ]);
  return { userId, phone, candidateId: candidate?.id ?? null, cvIds: cvRows.map((r) => r.id) };
}
