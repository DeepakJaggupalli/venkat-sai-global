import "server-only";

import { and, count, desc, eq, inArray, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { candidateProfiles, cvSubmissions, skillVideos, users } from "@/db/schema";
import type { SkillVideoStatus } from "@/db/schema/skill-videos";
import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { signToken, verifyToken } from "@/lib/signed-token";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";

import { parseVideoLink } from "./links";

/**
 * Skill videos as links (YouTube unlisted, Vimeo, Google Drive). Staff add them on the CV page (approved at once);
 * workers add them in the People Portal (waiting for review). Approved videos are shared with employers through a
 * signed page link (/v/<token>).
 */

export type VideoRow = typeof skillVideos.$inferSelect;
export type VideoInput = { url: string; title: string; trade?: string };
export type VideoOwner = { kind: "cv"; id: string } | { kind: "candidate"; id: string };

const PERMISSION = "candidates.manage" as const;
const MAX_PER_OWNER = 20;
const SHARE_PURPOSE = "skill-videos";
const SHARE_TTL_SECONDS = 90 * 24 * 3600;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

async function assertOn(): Promise<void> {
  if (!(await featureOn("ops.skill_videos"))) throw new ActionError("Skill videos are switched off at the moment.", { code: "feature_off" });
}

function cleanInput(input: VideoInput) {
  const link = parseVideoLink(input.url);
  if (!link) throw new ActionError("Paste the full link of the video (it starts with https://).", { fieldErrors: { url: ["Paste the full https link, for example a YouTube or Google Drive link"] } });
  const title = input.title.trim().slice(0, 120);
  if (!title) throw new ActionError("Write what the video shows.", { fieldErrors: { title: ["For example: 6G TIG root pass"] } });
  return { url: link.url, provider: link.provider, title, trade: input.trade?.trim().slice(0, 80) || null };
}

function ownerWhere(owner: VideoOwner): SQL {
  return owner.kind === "cv" ? eq(skillVideos.cvSubmissionId, owner.id) : eq(skillVideos.candidateId, owner.id);
}

async function assertRoom(owner: VideoOwner): Promise<void> {
  const [{ n }] = await db.select({ n: count() }).from(skillVideos).where(ownerWhere(owner));
  if (n >= MAX_PER_OWNER) throw new ActionError(`Up to ${MAX_PER_OWNER} videos per person. Remove an old one first.`);
}

/** Staff add a video link for a CV (approved at once: staff are the reviewers). */
export async function addVideoForCv(ctx: StaffContext, cvSubmissionId: string, input: VideoInput): Promise<{ id: string }> {
  staffOnly(ctx);
  await assertOn();
  const values = cleanInput(input);
  await assertRoom({ kind: "cv", id: cvSubmissionId });
  const now = new Date();
  const [row] = await db
    .insert(skillVideos)
    .values({ ...values, cvSubmissionId, status: "approved", reviewedAt: now, reviewedByUserId: ctx.user.id, addedByUserId: ctx.user.id })
    .returning({ id: skillVideos.id });
  await audit({ action: "skill_video.added", entityType: "skill_video", entityId: row!.id, actorUserId: ctx.user.id, metadata: { cvSubmissionId, provider: values.provider } });
  return { id: row!.id };
}

/** A worker adds a link from the People Portal (waits for staff review). */
export async function addVideoForCandidate(candidateId: string, userId: string, input: VideoInput): Promise<{ id: string }> {
  await assertOn();
  const values = cleanInput(input);
  await assertRoom({ kind: "candidate", id: candidateId });
  const [row] = await db.insert(skillVideos).values({ ...values, candidateId, status: "pending", addedByUserId: userId }).returning({ id: skillVideos.id });
  await audit({ action: "skill_video.added", entityType: "skill_video", entityId: row!.id, actorUserId: userId, metadata: { candidateId, provider: values.provider } });
  return { id: row!.id };
}

export async function listVideosFor(owner: VideoOwner): Promise<VideoRow[]> {
  return db.select().from(skillVideos).where(ownerWhere(owner)).orderBy(desc(skillVideos.createdAt)).limit(MAX_PER_OWNER);
}

export type ReviewVideoItem = VideoRow & { ownerName: string; ownerCode: string | null };

/** Command Centre review list (newest first), with the worker's name and CV code. */
export async function listVideosForReview(ctx: StaffContext, statuses: SkillVideoStatus[]): Promise<ReviewVideoItem[]> {
  staffOnly(ctx);
  const rows = await db
    .select({ v: skillVideos, cvName: cvSubmissions.name, cvCode: cvSubmissions.code, userName: users.displayName })
    .from(skillVideos)
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, skillVideos.cvSubmissionId))
    .leftJoin(candidateProfiles, eq(candidateProfiles.id, skillVideos.candidateId))
    .leftJoin(users, eq(users.id, candidateProfiles.userId))
    .where(inArray(skillVideos.status, statuses))
    .orderBy(desc(skillVideos.createdAt))
    .limit(200);
  return rows.map((r) => ({ ...r.v, ownerName: r.cvName ?? r.userName ?? "Worker", ownerCode: r.cvCode }));
}

export async function countVideosByStatus(): Promise<Record<SkillVideoStatus, number>> {
  const rows = await db.select({ status: skillVideos.status, n: count() }).from(skillVideos).groupBy(skillVideos.status);
  const out: Record<SkillVideoStatus, number> = { pending: 0, approved: 0, rejected: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}

export async function reviewVideo(ctx: StaffContext, id: string, decision: "approved" | "rejected", reason?: string): Promise<void> {
  staffOnly(ctx);
  const [row] = await db
    .update(skillVideos)
    .set({ status: decision, rejectReason: decision === "rejected" ? reason?.trim().slice(0, 300) || null : null, reviewedAt: new Date(), reviewedByUserId: ctx.user.id, updatedAt: new Date() })
    .where(eq(skillVideos.id, id))
    .returning({ id: skillVideos.id });
  if (!row) throw new ActionError("Video not found.", { code: "not_found" });
  await audit({ action: `skill_video.${decision}`, entityType: "skill_video", entityId: id, actorUserId: ctx.user.id });
}

/** Staff remove a video link (the video itself stays wherever it is hosted). */
export async function removeVideo(ctx: StaffContext, id: string): Promise<void> {
  staffOnly(ctx);
  const [row] = await db.delete(skillVideos).where(eq(skillVideos.id, id)).returning({ id: skillVideos.id });
  if (!row) throw new ActionError("Video not found.", { code: "not_found" });
  await audit({ action: "skill_video.removed", entityType: "skill_video", entityId: id, actorUserId: ctx.user.id });
}

/** A worker removes their own link while it is not yet approved, or any time from their account. */
export async function removeOwnVideo(candidateId: string, id: string): Promise<void> {
  const [row] = await db
    .delete(skillVideos)
    .where(and(eq(skillVideos.id, id), eq(skillVideos.candidateId, candidateId)))
    .returning({ id: skillVideos.id });
  if (!row) throw new ActionError("Video not found.", { code: "not_found" });
}

/** Private page with a worker's approved videos, to send to an employer (valid for about three months). */
export function videoShareUrl(owner: VideoOwner): { url: string; expiresAt: Date } {
  const { token, expiresAt } = signToken(SHARE_PURPOSE, `${owner.kind}:${owner.id}`, SHARE_TTL_SECONDS);
  return { url: absoluteUrl(`/v/${token}`), expiresAt };
}

export type SharedVideos = { name: string; trade: string | null; videos: VideoRow[] };

/** The shared page: first name, trade and approved videos only. Null for a bad or expired link. */
export async function getSharedVideos(token: string): Promise<SharedVideos | null> {
  const subject = verifyToken(token, SHARE_PURPOSE)?.subject;
  const [kind, id] = subject?.split(":") ?? [];
  if ((kind !== "cv" && kind !== "candidate") || !id) return null;
  const owner: VideoOwner = kind === "cv" ? { kind, id } : { kind, id };
  const videos = (await listVideosFor(owner)).filter((v) => v.status === "approved");
  let name = "Worker";
  let trade: string | null = videos[0]?.trade ?? null;
  if (owner.kind === "cv") {
    const [cv] = await db.select({ name: cvSubmissions.name, trade: cvSubmissions.tradeLabel }).from(cvSubmissions).where(eq(cvSubmissions.id, owner.id)).limit(1);
    if (!cv) return null;
    name = cv.name;
    trade = trade ?? cv.trade;
  } else {
    const [p] = await db.select({ name: users.displayName }).from(candidateProfiles).innerJoin(users, eq(users.id, candidateProfiles.userId)).where(eq(candidateProfiles.id, owner.id)).limit(1);
    if (!p) return null;
    name = p.name ?? "Worker";
  }
  return { name: name.trim().split(/\s+/)[0] ?? name, trade, videos };
}
