import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { employerShortlistEvents, employerShortlistItems, employerShortlists } from "@/db/schema";
import type { EmployerShortlistDetailLevel } from "@/db/schema/employer-shortlists";
import { ActionError } from "@/lib/actions";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logDataAccess } from "@/modules/audit";
import { notify, notifyStaff } from "@/modules/notifications";
import { featureOn } from "@/modules/settings/feature-gate";

import { ANSWER_ALERT_BUCKET_MINUTES, RATE_LIMITS, SHORTLIST_FEATURE, type LinkState } from "./constants";
import { buildShortlistPack, type ShortlistPack } from "./pack";
import { shouldRecordOpen, summariseAnswers, type AnswerSummary } from "./rules";
import type { AnswerInput } from "./schemas";
import { activeStaffAmong } from "./service";
import { readShortlistToken } from "./tokens";
import { loadShortlistRequirement, loadShortlistView, type ShortlistView, type ShortlistViewItem } from "./view";

/**
 * The employer's side of a shortlist link (no account: the signed token is the only credential). Every call reads the
 * token, compares its version with the shortlist's, and rebuilds the view (state, trust and detail level) from the
 * database. Opens, downloads and answers are recorded with the pseudonymous IP hash only, and each person's data-access
 * log gets a row per view and download (actor: the requirement's organisation). Tokens are never logged.
 */

export type LinkProblem = Exclude<LinkState, "open" | "draft">;
export type ResolvedLink = { kind: "invalid" } | { kind: "problem"; state: LinkProblem } | { kind: "open"; view: ShortlistView };

export type RequestFacts = { ipHash: string | null; userAgent?: string | null };

/**
 * Forged, unknown or never-shared → invalid (404). A genuine older link (shared again or stopped) → stopped; a genuine
 * link past its 90-day limit → expired (the database end is never later, so this is the safety net).
 */
export async function resolveShortlistLink(token: string, now: Date = new Date()): Promise<ResolvedLink> {
  const claims = readShortlistToken(token, now);
  if (!claims) return { kind: "invalid" };
  const view = await loadShortlistView(claims.shortlistId, { now });
  if (!view || view.shortlist.linkVersion === 0 || claims.version > view.shortlist.linkVersion) return { kind: "invalid" };
  if (claims.version !== view.shortlist.linkVersion) return { kind: "problem", state: "stopped" };
  if (view.state === "draft") return { kind: "invalid" };
  if (view.state !== "open") return { kind: "problem", state: view.state };
  if (claims.pastCap) return { kind: "problem", state: "expired" };
  return { kind: "open", view };
}

function accessReason(view: ShortlistView): string {
  return `Employer shortlist ${view.shortlist.code}`;
}

async function logPeople(view: ShortlistView, items: readonly ShortlistViewItem[], access: "view" | "download", dataCategory: string, tx: DbOrTx): Promise<void> {
  for (const item of items) {
    await logDataAccess(
      {
        actorUserId: null,
        actorOrganizationId: view.requirement.organizationId,
        subjectType: item.subject.type,
        subjectId: item.subject.id,
        subjectUserId: item.subject.userId,
        dataCategory,
        accessType: access,
        reason: accessReason(view),
        metadata: { shortlistId: view.shortlist.id, requirementId: view.requirement.id, number: item.number, level: view.level },
      },
      tx,
    );
  }
}

/**
 * Count an open (at most once per OPEN_DEDUPE_MINUTES per IP hash) and log a "view" for every person shown. The page
 * calls it only for real browsers (link previews get a page without data). True when it was counted.
 */
export async function recordShortlistOpen(view: ShortlistView, meta: RequestFacts, now: Date = new Date()): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.select({ id: employerShortlists.id }).from(employerShortlists).where(eq(employerShortlists.id, view.shortlist.id)).for("update").limit(1);
    const [last] = await tx
      .select({ at: employerShortlistEvents.createdAt })
      .from(employerShortlistEvents)
      .where(and(eq(employerShortlistEvents.shortlistId, view.shortlist.id), eq(employerShortlistEvents.kind, "opened"), meta.ipHash ? eq(employerShortlistEvents.ipHash, meta.ipHash) : isNull(employerShortlistEvents.ipHash)))
      .orderBy(desc(employerShortlistEvents.createdAt))
      .limit(1);
    if (!shouldRecordOpen(last?.at ?? null, now)) return false;
    await tx.insert(employerShortlistEvents).values({ shortlistId: view.shortlist.id, kind: "opened", ipHash: meta.ipHash, createdAt: now });
    await tx.update(employerShortlists).set({ lastOpenedAt: now }).where(eq(employerShortlists.id, view.shortlist.id));
    await logPeople(view, view.items, "view", "profile", tx);
    return true;
  });
}

function linkProblemError(state: LinkProblem | "invalid"): ActionError {
  if (state === "expired") return new ActionError("This shortlist link has expired. Please message Venkat Sai Global for a new link.", { code: "expired" });
  if (state === "closed") return new ActionError("This requirement is closed, so the shortlist can no longer be answered. Please message Venkat Sai Global.", { code: "closed" });
  return new ActionError("This shortlist link no longer works. Please message Venkat Sai Global for a new link.", { code: "not_found" });
}

async function limited(key: string, [limit, windowSeconds]: readonly [number, number]): Promise<boolean> {
  return !(await rateLimit(key, limit, windowSeconds)).allowed;
}

/** Page views per IP hash (120 an hour). True when the visitor is over the limit. */
export async function pageRateLimited(meta: RequestFacts): Promise<boolean> {
  return limited(`shortlist-page:${meta.ipHash ?? "unknown"}`, RATE_LIMITS.page);
}

/**
 * "Send answers": saves a decision (and optional note) per candidate number. Numbers must belong to this shortlist's
 * visible people (agreement confirmed); answers can change while the link is open. One staff alert per submit
 * (deduplicated per 10 minutes); the audit row and the alert hold counts only, never names or notes.
 */
export async function answerShortlist(input: AnswerInput, meta: RequestFacts, now: Date = new Date()): Promise<AnswerSummary> {
  if (!(await featureOn(SHORTLIST_FEATURE))) throw new ActionError("This service is switched off at the moment. Please contact us on WhatsApp.", { code: "feature_off" });
  if (await limited(`shortlist-answer:${meta.ipHash ?? "unknown"}`, RATE_LIMITS.answerPerIp)) throw new ActionError("Too many tries. Please try again later.", { code: "rate_limited" });
  const link = await resolveShortlistLink(input.token, now);
  if (link.kind === "invalid") throw linkProblemError("invalid");
  if (link.kind === "problem") throw linkProblemError(link.state);
  const { view } = link;
  if (await limited(`shortlist-answer:${view.shortlist.id}`, RATE_LIMITS.answerPerShortlist)) throw new ActionError("Too many answers were sent today. Please try again tomorrow or message us.", { code: "rate_limited" });
  const byNumber = new Map(view.items.map((i) => [i.number, i]));
  const unknown = input.answers.filter((a) => !byNumber.has(a.number)).map((a) => a.number);
  if (unknown.length) throw new ActionError(`Candidate ${unknown.join(", ")} is not on this shortlist any more. Reload the page and send your answers again.`, { code: "not_found" });

  const requirement = await loadShortlistRequirement(view.requirement.id);
  const summary = await db.transaction(async (tx) => {
    const [locked] = await tx.select({ linkVersion: employerShortlists.linkVersion, status: employerShortlists.status }).from(employerShortlists).where(eq(employerShortlists.id, view.shortlist.id)).for("update").limit(1);
    if (!locked || locked.status !== "shared" || locked.linkVersion !== view.shortlist.linkVersion) throw linkProblemError("stopped");
    let changed = 0;
    const decisions = new Map(view.items.map((i) => [i.number, i.decision]));
    for (const a of input.answers) {
      if (!a.decision) continue;
      const item = byNumber.get(a.number)!;
      const note = a.note?.trim() || null;
      decisions.set(a.number, a.decision);
      if (item.decision === a.decision && item.employerNote === note) continue;
      await tx.update(employerShortlistItems).set({ decision: a.decision, employerNote: note, decidedAt: now }).where(and(eq(employerShortlistItems.id, item.id), eq(employerShortlistItems.shortlistId, view.shortlist.id)));
      changed++;
    }
    await tx
      .update(employerShortlists)
      .set({ respondentName: input.respondentName?.trim() || view.shortlist.respondentName, respondentRole: input.respondentRole?.trim() || view.shortlist.respondentRole, lastAnsweredAt: now })
      .where(eq(employerShortlists.id, view.shortlist.id));
    await tx.insert(employerShortlistEvents).values({ shortlistId: view.shortlist.id, kind: "answered", ipHash: meta.ipHash, createdAt: now });
    const counts = summariseAnswers([...decisions.values()].map((decision) => ({ decision })));
    await audit({
      action: "employer_shortlist.answered",
      entityType: "employer_shortlist",
      entityId: view.shortlist.id,
      organizationId: view.requirement.organizationId,
      actorUserId: null,
      actorType: "anonymous",
      metadata: { requirementId: view.requirement.id, answers: input.answers.filter((a) => a.decision).length, changed, interview: counts.interview, maybe: counts.maybe, notSuitable: counts.notSuitable, open: counts.open },
      tx,
    });
    const [s] = await tx.select({ createdBy: employerShortlists.createdByUserId, sharedBy: employerShortlists.sharedByUserId }).from(employerShortlists).where(eq(employerShortlists.id, view.shortlist.id)).limit(1);
    const recipients = await activeStaffAmong([requirement.assignedToUserId, s?.createdBy ?? null, s?.sharedBy ?? null], tx);
    const alert = {
      event: "employer_shortlist.answered" as const,
      data: {
        code: view.shortlist.code,
        title: view.shortlist.title,
        requirementCode: view.requirement.code,
        requirementTitle: view.requirement.title,
        employerName: view.requirement.employerName,
        interview: counts.interview,
        maybe: counts.maybe,
        notSuitable: counts.notSuitable,
        open: counts.open,
        respondentName: input.respondentName?.trim() || view.shortlist.respondentName || undefined,
      },
      link: `/admin/requirements/${view.requirement.id}/shortlists/${view.shortlist.id}`,
      dedupeKey: `employer-shortlist-answered:${view.shortlist.id}:${Math.floor(now.getTime() / (ANSWER_ALERT_BUCKET_MINUTES * 60_000))}`,
    };
    if (recipients.length) await notify({ ...alert, recipients: recipients.map((userId) => ({ userId })) }, { tx });
    else await notifyStaff({ ...alert, permission: "recruitment.manage" }, { tx });
    return counts;
  });
  return summary;
}

export type EmployerPackResult = { kind: "ok"; pack: ShortlistPack } | { kind: "not_found" } | { kind: "gone" } | { kind: "rate_limited" };

/** GET /shortlist/<token>/pack/<number>: the person's PDF at the level the employer may see now (logged). */
export async function employerPack(token: string, number: number, meta: RequestFacts, now: Date = new Date()): Promise<EmployerPackResult> {
  const link = await resolveShortlistLink(token, now);
  if (link.kind === "invalid") return { kind: "not_found" };
  if (link.kind === "problem") return { kind: "gone" };
  const item = link.view.items.find((i) => i.number === number);
  if (!item) return { kind: "not_found" };
  if (await limited(`shortlist-pdf:${meta.ipHash ?? "unknown"}`, RATE_LIMITS.employerPdf)) return { kind: "rate_limited" };
  const level: EmployerShortlistDetailLevel = link.view.level;
  const pack = await buildShortlistPack({ view: link.view, item, level, now });
  await db.transaction(async (tx) => {
    await tx.insert(employerShortlistEvents).values({ shortlistId: link.view.shortlist.id, itemId: item.id, kind: "pack_downloaded", ipHash: meta.ipHash, createdAt: now });
    await logPeople(link.view, [item], "download", level === "full" ? "documents" : "profile", tx);
  });
  return { kind: "ok", pack };
}
