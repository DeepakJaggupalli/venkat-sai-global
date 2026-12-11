import "server-only";

import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";

import { db } from "@/db";
import { interviewScoreSheets } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { rateLimit } from "@/lib/rate-limit";
import { getRequestMeta } from "@/lib/request";
import { logDataAccess } from "@/modules/audit";
import { isLinkPreviewBot } from "@/modules/employer-shortlists/rules";
import { orgCan, type OrgContext } from "@/modules/identity/authz";
import { forbiddenError, notFoundError } from "@/modules/organizations/errors";
import { featureOff } from "@/modules/settings/feature-gate";

import { OPEN_DEDUPE_MINUTES, PORTAL_PERMISSION, RATE_LIMITS, SCORES_FEATURES } from "./constants";
import { loadPortalSheet } from "./queries";
import type { LinkScoreFormInput, ScoreFormInput } from "./schemas";
import { scoreSheetPerson, syncSheetRows, type SavedScore } from "./service";
import { readSheetToken } from "./tokens";
import { employerPeople, loadRequirementRef, loadSheetView, type SheetView } from "./view";

/**
 * The employer's side of a score sheet: the private link (no account: the signed token is the only credential) and
 * Employer Portal members of the requirement's organisation. Every call reads the token, compares its version with
 * the sheet's and rebuilds the view (link state, the day, who the employer may see) from the database. Opens are
 * counted once per OPEN_DEDUPE_MINUTES per IP hash (or member), with a data-access log row per person shown. Tokens are
 * never logged.
 */

export type LinkProblem = "expired" | "stopped" | "cancelled";
export type ResolvedSheetLink = { kind: "invalid" } | { kind: "problem"; state: LinkProblem } | { kind: "open"; view: SheetView };
export type RequestFacts = { ipHash: string | null };

/**
 * Forged, unknown or never-shared → invalid (404). A genuine older link (shared again or stopped) → stopped; a
 * genuine link past its 30-day cap → expired. People booked since the last open get their rows first (write on open,
 * idempotent, under the sheet's lock).
 */
export async function resolveSheetLink(token: string, now: Date = new Date()): Promise<ResolvedSheetLink> {
  const claims = readSheetToken(token, now);
  if (!claims) return { kind: "invalid" };
  const view = await loadSheetView({ sheetId: claims.sheetId }, { now });
  if (!view || view.slot.kind !== "interview" || view.sheet.linkVersion === 0 || claims.version > view.sheet.linkVersion) return { kind: "invalid" };
  if (claims.version !== view.sheet.linkVersion) return { kind: "problem", state: "stopped" };
  if (view.state === "draft") return { kind: "invalid" };
  if (view.state !== "live") return { kind: "problem", state: view.state };
  if (claims.pastCap) return { kind: "problem", state: "expired" };
  if (await syncSheetRows(view.sheet.id)) return { kind: "open", view: (await loadSheetView({ sheetId: view.sheet.id }, { now })) ?? view };
  return { kind: "open", view };
}

async function limited(key: string, [limit, windowSeconds]: readonly [number, number]): Promise<boolean> {
  return !(await rateLimit(key, limit, windowSeconds)).allowed;
}

/** Page views per IP hash. True when the visitor is over the limit. */
export async function pageRateLimited(meta: RequestFacts): Promise<boolean> {
  return limited(`interview-scores-page:${meta.ipHash ?? "unknown"}`, RATE_LIMITS.page);
}

export type SheetViewer = { kind: "link"; ipHash: string | null } | { kind: "portal"; userId: string; organizationId: string };

/**
 * Count an open (at most once per OPEN_DEDUPE_MINUTES per IP hash or member) and log a "view" of each person the
 * employer sees. Pages call it only for real browsers. True when it was counted.
 */
export async function recordSheetOpen(view: SheetView, viewer: SheetViewer, now: Date = new Date()): Promise<boolean> {
  const who = viewer.kind === "link" ? `ip:${viewer.ipHash ?? "unknown"}` : `user:${viewer.userId}`;
  if (await limited(`interview-scores-open:${view.sheet.id}:${who}`, [1, OPEN_DEDUPE_MINUTES * 60])) return false;
  const requirement = await loadRequirementRef(view.slot.requirementId);
  const people = new Map(view.people.map((p) => [p.id, p]));
  await db.transaction(async (tx) => {
    await tx.update(interviewScoreSheets).set({ lastOpenedAt: now }).where(eq(interviewScoreSheets.id, view.sheet.id));
    for (const shown of employerPeople(view)) {
      const person = people.get(shown.id)!;
      await logDataAccess(
        {
          actorUserId: viewer.kind === "portal" ? viewer.userId : null,
          actorOrganizationId: viewer.kind === "portal" ? viewer.organizationId : (requirement?.organizationId ?? null),
          subjectType: "slot_booking",
          subjectId: person.bookingId,
          subjectUserId: person.bookingUserId,
          dataCategory: "profile",
          accessType: "view",
          reason: viewer.kind === "portal" ? "Interview score sheet (Employer Portal)" : "Interview score sheet (employer link)",
          metadata: { sheetId: view.sheet.id, slotId: view.slot.id, number: person.number },
        },
        tx,
      );
    }
  });
  return true;
}

const SWITCHED_OFF = () => new ActionError("Interview score sheets are switched off at the moment. Please message Venkat Sai Global on WhatsApp.", { code: "feature_off" });
const TOO_MANY = () => new ActionError("Too many saves in a short time. Please wait a few minutes and try again.", { code: "rate_limited" });

function linkProblemError(state: LinkProblem | "invalid"): ActionError {
  if (state === "expired") return new ActionError("This score sheet link has expired. Please message Venkat Sai Global for a new link.", { code: "expired" });
  if (state === "cancelled") return new ActionError("This interview day was cancelled, so the score sheet is closed.", { code: "cancelled" });
  return new ActionError("This score sheet link no longer works. Please message Venkat Sai Global for the current link.", { code: "not_found" });
}

/**
 * Save through the private link: rate limits per IP hash and per sheet, then the shared scoring core, which re-checks
 * under the sheet's lock that this token's version is still the sheet's and that the link works now.
 */
export async function saveLinkScore(input: LinkScoreFormInput, meta: RequestFacts, now: Date = new Date()): Promise<SavedScore> {
  if (await featureOff(...SCORES_FEATURES)) throw SWITCHED_OFF();
  if (await limited(`interview-scores-save:${meta.ipHash ?? "unknown"}`, RATE_LIMITS.savePerIp)) throw TOO_MANY();
  const claims = readSheetToken(input.token, now);
  if (!claims) throw linkProblemError("invalid");
  if (await limited(`interview-scores-save-sheet:${claims.sheetId}`, RATE_LIMITS.savePerSheet)) throw TOO_MANY();
  return scoreSheetPerson(
    claims.sheetId,
    input,
    {
      source: "employer_link",
      userId: null,
      fallbackName: null,
      check: (view) => {
        if (view.sheet.linkVersion === 0 || claims.version > view.sheet.linkVersion) throw linkProblemError("invalid");
        if (claims.version !== view.sheet.linkVersion) throw linkProblemError("stopped");
        if (view.state === "draft") throw linkProblemError("invalid");
        if (view.state !== "live") throw linkProblemError(view.state);
        if (claims.pastCap) throw linkProblemError("expired");
      },
    },
    now,
  );
}

/**
 * Save as an Employer Portal member (employer.interviews.manage): the day's requirement must be the member's
 * organisation's and the sheet shared and open now. Their account name is used when they leave the name empty.
 */
export async function saveMemberScore(ctx: OrgContext<"employer">, input: ScoreFormInput, now: Date = new Date()): Promise<SavedScore> {
  if (await featureOff(...SCORES_FEATURES)) throw SWITCHED_OFF();
  if (!orgCan(ctx, PORTAL_PERMISSION)) throw forbiddenError();
  if (await limited(`interview-scores-save-sheet:${input.sheetId}`, RATE_LIMITS.savePerSheet)) throw TOO_MANY();
  return scoreSheetPerson(
    input.sheetId,
    input,
    {
      source: "employer_portal",
      userId: ctx.user.id,
      fallbackName: ctx.user.displayName,
      check: async (view, tx) => {
        const requirement = await loadRequirementRef(view.slot.requirementId, tx);
        if (!requirement || requirement.organizationId !== ctx.organization.id) throw notFoundError("This score sheet could not be found.");
        if (view.state !== "live") throw linkProblemError(view.state === "draft" ? "invalid" : view.state);
      },
    },
    now,
  );
}

export type LinkPage = { kind: "notice"; notice: LinkProblem | "busy" | "preview" } | { kind: "open"; view: SheetView };

/**
 * The checks every page of the private link makes, in order: link previews get a notice without data, then the page
 * rate limit, then the token (forged or unknown → 404), then the link's state. An open is counted (and each person's
 * view logged) for real browsers.
 */
export async function loadLinkPage(token: string, now: Date = new Date()): Promise<LinkPage> {
  const meta = await getRequestMeta();
  if (isLinkPreviewBot(meta.userAgent)) return { kind: "notice", notice: "preview" };
  if (await pageRateLimited(meta)) return { kind: "notice", notice: "busy" };
  const link = await resolveSheetLink(token, now);
  if (link.kind === "invalid") notFound();
  if (link.kind === "problem") return { kind: "notice", notice: link.state };
  await recordSheetOpen(link.view, { kind: "link", ipHash: meta.ipHash }, now);
  return link;
}

/**
 * An Employer Portal sheet page: the requirement must be the member's organisation's and the sheet shared and open
 * now (else null → 404). People booked since the last open get their rows; the open is counted and logged.
 */
export async function loadPortalPage(ctx: OrgContext<"employer">, requirementId: string, sheetId: string, now: Date = new Date()): Promise<{ view: SheetView; requirement: { id: string; code: string; title: string } } | null> {
  const found = await loadPortalSheet(ctx, requirementId, sheetId, now);
  if (!found) return null;
  const view = (await syncSheetRows(found.view.sheet.id)) ? ((await loadSheetView({ sheetId: found.view.sheet.id }, { now })) ?? found.view) : found.view;
  await recordSheetOpen(view, { kind: "portal", userId: ctx.user.id, organizationId: ctx.organization.id }, now);
  return { view, requirement: found.requirement };
}
