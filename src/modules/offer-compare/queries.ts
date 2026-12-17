import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { jobs, savedJobs } from "@/db/schema";
import type { SessionUser } from "@/modules/identity/session";
import { loadJobVisibilityFlags, publicJobConditions } from "@/modules/jobs/filters";
import { getPublicJobBySlug } from "@/modules/jobs/queries";
import type { PublicJobDetail } from "@/modules/jobs/types";

/**
 * Reads of "Compare saved jobs" in the People Portal. Always scoped to the signed-in user's own saved jobs; a job the
 * user did not save is never returned, and the job details come from the public job query (same visibility,
 * confidential-employer and recruiting-agent rules as the job page).
 */

/** Most choices offered in each select of the compare form. */
export const COMPARE_SAVED_MAX = 50;

export type SavedJobChoice = { slug: string; title: string; code: string };

/** The user's saved jobs that are still open, newest saved first, at most COMPARE_SAVED_MAX. */
export async function listSavedJobsForCompare(user: SessionUser): Promise<SavedJobChoice[]> {
  const visible = publicJobConditions(await loadJobVisibilityFlags());
  return db
    .select({ slug: jobs.slug, title: jobs.title, code: jobs.code })
    .from(savedJobs)
    .innerJoin(jobs, eq(jobs.id, savedJobs.jobId))
    .where(and(eq(savedJobs.userId, user.id), ...visible))
    .orderBy(desc(savedJobs.createdAt))
    .limit(COMPARE_SAVED_MAX);
}

/** Both jobs, in the order asked, only when the user saved both and both are still publicly listed; otherwise null. */
export async function getSavedJobsPair(user: SessionUser, candidateId: string, a: string, b: string): Promise<[PublicJobDetail, PublicJobDetail] | null> {
  const saved = await db
    .select({ slug: jobs.slug })
    .from(savedJobs)
    .innerJoin(jobs, eq(jobs.id, savedJobs.jobId))
    .where(and(eq(savedJobs.userId, user.id), inArray(jobs.slug, [a, b])));
  const slugs = new Set(saved.map((row) => row.slug));
  if (!slugs.has(a) || !slugs.has(b)) return null;
  const viewer = { userId: user.id, candidateId };
  const [jobA, jobB] = await Promise.all([getPublicJobBySlug(a, viewer), getPublicJobBySlug(b, viewer)]);
  return jobA && jobB ? [jobA, jobB] : null;
}
