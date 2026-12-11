import "server-only";

import { and, eq, inArray, isNull, lt, notExists, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { files, workerStories } from "@/db/schema";
import { audit } from "@/modules/audit";
import { softDeleteFile } from "@/modules/files";
import { getSetting } from "@/modules/settings";

/**
 * worker_stories.daily (runs while the switch is off too; idempotent, batches of 200):
 *   1. a wording change the worker did not answer within stories.confirm_days closes as "no answer" and the story goes
 *      back to "To approve" with the worker's own words;
 *   2. rejected stories and withdrawn tombstones older than stories.closed_keep_days are deleted (photos soft-deleted
 *      first; files.purge removes the bytes);
 *   3. story photos no story points to any more (a deleted CV, a failed send) are soft-deleted after a day.
 */

const BATCH = 200;
const MAX_BATCHES = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

export type StoriesDailySummary = { expired: number; deleted: number; orphanPhotos: number };

async function expireSuggestions(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - (await getSetting("stories.confirm_days")) * DAY_MS);
  let total = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const due = await db
      .select({ id: workerStories.id })
      .from(workerStories)
      .where(and(eq(workerStories.status, "awaiting_worker"), lt(workerStories.proposedAt, cutoff)))
      .limit(BATCH);
    if (!due.length) break;
    const ids = due.map((r) => r.id);
    const expired = await db
      .update(workerStories)
      .set({ status: "pending", proposedText: null, proposalOutcome: "expired", proposalClosedAt: now })
      .where(and(inArray(workerStories.id, ids), eq(workerStories.status, "awaiting_worker")))
      .returning({ id: workerStories.id });
    for (const row of expired) await audit({ action: "worker_story.proposal_expired", entityType: "worker_story", entityId: row.id, actorType: "system" });
    total += expired.length;
    if (due.length < BATCH) break;
  }
  return total;
}

async function deleteClosed(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - (await getSetting("stories.closed_keep_days")) * DAY_MS);
  const due = or(
    and(eq(workerStories.status, "rejected"), lt(sql`coalesce(${workerStories.reviewedAt}, ${workerStories.updatedAt})`, cutoff)),
    and(eq(workerStories.status, "withdrawn"), lt(workerStories.withdrawnAt, cutoff)),
  );
  let total = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const rows = await db.select({ id: workerStories.id, photoFileId: workerStories.photoFileId }).from(workerStories).where(due).limit(BATCH);
    if (!rows.length) break;
    for (const row of rows) if (row.photoFileId) await softDeleteFile(row.photoFileId, { actorUserId: null, reason: "Worker story retention" });
    const deleted = await db
      .delete(workerStories)
      .where(and(inArray(workerStories.id, rows.map((r) => r.id)), due))
      .returning({ id: workerStories.id });
    total += deleted.length;
    if (rows.length < BATCH) break;
  }
  if (total) await audit({ action: "worker_story.purged", entityType: "worker_story", actorType: "system", metadata: { deleted: total } });
  return total;
}

async function sweepOrphanPhotos(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - DAY_MS);
  let total = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const orphans = await db
      .select({ id: files.id })
      .from(files)
      .where(
        and(
          eq(files.purpose, "worker_story_photo"),
          isNull(files.deletedAt),
          lt(files.createdAt, cutoff),
          notExists(db.select({ one: sql`1` }).from(workerStories).where(eq(workerStories.photoFileId, files.id))),
        ),
      )
      .limit(BATCH);
    for (const file of orphans) if (await softDeleteFile(file.id, { actorUserId: null, reason: "Unused worker story photo" })) total++;
    if (orphans.length < BATCH) break;
  }
  return total;
}

export async function runWorkerStoriesDaily(now: Date = new Date()): Promise<StoriesDailySummary> {
  const expired = await expireSuggestions(now);
  const deleted = await deleteClosed(now);
  const orphanPhotos = await sweepOrphanPhotos(now);
  return { expired, deleted, orphanPhotos };
}
