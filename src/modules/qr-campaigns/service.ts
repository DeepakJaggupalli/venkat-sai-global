import "server-only";

import { and, count, eq, sql } from "drizzle-orm";
import { cookies } from "next/headers";

import { featureForPath } from "@/config/feature-paths";
import { SETTINGS } from "@/config/settings";
import { db, type DbOrTx } from "@/db";
import { callbackRequests, currencies, cvSubmissions, qrCampaignResults, qrCampaigns, qrCampaignVisits, slotBookings } from "@/db/schema";
import { QR_CAMPAIGN_CODE_RE, type QrCampaignChannel, type QrCampaignResultKind, type QrCampaignRow, type QrCampaignStatus } from "@/db/schema/qr-campaigns";
import { ActionError } from "@/lib/actions";
import { slugify } from "@/lib/http";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { MAX_AMOUNT_MINOR } from "@/modules/commercial/constants";
import { forbidden, isUniqueViolation, notFound } from "@/modules/commercial/errors";
import { parseDecimalToMinor } from "@/modules/commercial/money";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";
import { todayInZone } from "@/modules/training/rules";

import { CAMPAIGN_COOKIE, CAMPAIGN_COOKIE_MAX_DAYS, readCampaignCookie } from "./cookie";
import { QR_CAMPAIGNS_EDIT, QR_CAMPAIGNS_RESULTS_FEATURE, QR_CAMPAIGNS_VIEW } from "./labels";
import { campaignLandingUrl, safeLandingPath } from "./landing";
import type { CampaignFormInput, CampaignStatusInput } from "./schemas";

/**
 * Writes of the QR campaign tracker: campaigns (create, edit, pause, end), the /q/<code> visit count and the CVs,
 * bookings and call-backs that came after a campaign link.
 *
 * Privacy: a visit adds one to (campaign, India day, channel); the visitor's IP hash is used only for the one-hour
 * repeat limit in the rate-limit store and is never written next to the count (the same rule as the share kit). A
 * result row points to the CV, booking or call-back it counts and names no one by itself; the vsg_cmp cookie holds
 * the campaign code only.
 *
 * Codes are never reused (campaigns are never deleted) and a code cannot change once its link has been opened, so
 * printed QR codes keep working.
 */

/** One counted visit per visitor and campaign per hour (as share-kit's VISIT_REPEAT_SECONDS). */
const VISIT_REPEAT_SECONDS = 60 * 60;
/** Link previews (WhatsApp, Facebook, Telegram) fetch the link without a person behind them (share-kit's PREVIEW_AGENT_RE). */
const PREVIEW_AGENT_RE = /bot|crawler|spider|preview|facebookexternalhit|whatsapp\/|headless/i;
/** Visits are counted per India day, as share_kit_visits. */
const VISIT_ZONE = "Asia/Kolkata";
const CODE_BASE_MAX = 32;

export type CampaignLink = Pick<QrCampaignRow, "id" | "code" | "status" | "landingPath">;
type CookieReader = { get(name: string): { value: string } | undefined };

function assertCan(ctx: StaffContext, permission: typeof QR_CAMPAIGNS_VIEW | typeof QR_CAMPAIGNS_EDIT): void {
  if (!staffCan(ctx, permission)) throw forbidden();
}

function fieldError(field: string, message: string): ActionError {
  return new ActionError(message, { fieldErrors: { [field]: [message] } });
}

/** Cost in exact minor units of an active currency, or both null when no cost was typed. */
async function parseCost(tx: DbOrTx, input: CampaignFormInput): Promise<{ costMinor: number | null; costCurrency: string | null }> {
  if (input.cost === undefined || !input.costCurrency) return { costMinor: null, costCurrency: null };
  const [currency] = await tx.select({ code: currencies.code, minorUnits: currencies.minorUnits, isActive: currencies.isActive }).from(currencies).where(eq(currencies.code, input.costCurrency)).limit(1);
  if (!currency?.isActive) throw fieldError("costCurrency", "Choose a currency from the list");
  const parsed = parseDecimalToMinor(input.cost, currency.minorUnits);
  if (!parsed.ok) throw fieldError("cost", parsed.error);
  if (parsed.minor < 0) throw fieldError("cost", "The cost cannot be negative");
  if (parsed.minor > MAX_AMOUNT_MINOR) throw fieldError("cost", "The cost is too large");
  return { costMinor: parsed.minor, costCurrency: currency.code };
}

/** A free code made from the name ("Anakapalli village poster" → "anakapalli-village-poster", then -2, -3...). */
async function freshCode(tx: DbOrTx, name: string): Promise<string> {
  const slug = slugify(name, CODE_BASE_MAX);
  const base = slug.length >= 3 ? slug : `campaign${slug ? `-${slug}` : ""}`;
  const taken = async (code: string) => (await tx.select({ id: qrCampaigns.id }).from(qrCampaigns).where(eq(qrCampaigns.code, code)).limit(1)).length > 0;
  for (let i = 1; i < 100; i++) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    if (QR_CAMPAIGN_CODE_RE.test(candidate) && !(await taken(candidate))) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

function auditFacts(row: Pick<QrCampaignRow, "code" | "kind" | "status" | "landingPath" | "startsOn" | "endsOn" | "costMinor" | "costCurrency">) {
  return { code: row.code, kind: row.kind, status: row.status, landingPath: row.landingPath, startsOn: row.startsOn, endsOn: row.endsOn, costMinor: row.costMinor, costCurrency: row.costCurrency };
}

function uniqueCodeError(error: unknown): never {
  if (isUniqueViolation(error, "qr_campaigns_code_uq")) throw fieldError("code", "This code is already used by another campaign. Choose another.");
  throw error;
}

/** New campaign (active). A blank code is made from the name. */
export async function createCampaign(ctx: StaffContext, input: CampaignFormInput): Promise<{ id: string; code: string }> {
  assertCan(ctx, QR_CAMPAIGNS_EDIT);
  try {
    return await db.transaction(async (tx) => {
      const cost = await parseCost(tx, input);
      const code = input.code ?? (await freshCode(tx, input.name));
      const [created] = await tx
        .insert(qrCampaigns)
        .values({
          code,
          name: input.name,
          kind: input.kind,
          place: input.place ?? null,
          landingPath: input.landingPath,
          startsOn: input.startsOn ?? null,
          endsOn: input.endsOn ?? null,
          ...cost,
          notes: input.notes ?? null,
          createdByUserId: ctx.user.id,
        })
        .returning();
      await audit({ action: "qr_campaign.created", entityType: "qr_campaign", entityId: created!.id, metadata: auditFacts(created!), tx });
      return { id: created!.id, code: created!.code };
    });
  } catch (error) {
    uniqueCodeError(error);
  }
}

/** True once the short link has been counted or a result came from it: the code is then fixed. */
export async function campaignCodeLocked(tx: DbOrTx, campaignId: string): Promise<boolean> {
  const [[visits], [results]] = await Promise.all([
    tx.select({ n: count() }).from(qrCampaignVisits).where(eq(qrCampaignVisits.campaignId, campaignId)),
    tx.select({ n: count() }).from(qrCampaignResults).where(eq(qrCampaignResults.campaignId, campaignId)),
  ]);
  return (visits?.n ?? 0) + (results?.n ?? 0) > 0;
}

/** Edit a campaign. A blank code keeps the current one; a new code is refused once the link has been opened. */
export async function updateCampaign(ctx: StaffContext, input: CampaignFormInput & { id: string }): Promise<{ id: string; code: string }> {
  assertCan(ctx, QR_CAMPAIGNS_EDIT);
  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(qrCampaigns).where(eq(qrCampaigns.id, input.id)).for("update").limit(1);
      if (!existing) throw notFound("Campaign");
      const code = input.code ?? existing.code;
      if (code !== existing.code && (await campaignCodeLocked(tx, existing.id))) {
        throw fieldError("code", "The code cannot change after the link has been opened: printed QR codes must keep working. Make a new campaign instead.");
      }
      const cost = await parseCost(tx, input);
      const values = {
        code,
        name: input.name,
        kind: input.kind,
        place: input.place ?? null,
        landingPath: input.landingPath,
        startsOn: input.startsOn ?? null,
        endsOn: input.endsOn ?? null,
        ...cost,
        notes: input.notes ?? null,
      };
      const changed = (Object.keys(values) as (keyof typeof values)[]).filter((key) => values[key] !== existing[key]);
      if (changed.length) {
        const [updated] = await tx.update(qrCampaigns).set({ ...values, updatedAt: new Date() }).where(eq(qrCampaigns.id, existing.id)).returning();
        await audit({ action: "qr_campaign.updated", entityType: "qr_campaign", entityId: existing.id, metadata: { ...auditFacts(updated!), changed }, tx });
      }
      return { id: existing.id, code };
    });
  } catch (error) {
    uniqueCodeError(error);
  }
}

/** Pause, end or restart a campaign. Paused and ended links still open the page but count nothing. */
export async function setCampaignStatus(ctx: StaffContext, input: CampaignStatusInput): Promise<{ id: string; status: QrCampaignStatus }> {
  assertCan(ctx, QR_CAMPAIGNS_EDIT);
  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ id: qrCampaigns.id, status: qrCampaigns.status }).from(qrCampaigns).where(eq(qrCampaigns.id, input.id)).for("update").limit(1);
    if (!existing) throw notFound("Campaign");
    if (existing.status === input.status) return { id: existing.id, status: existing.status };
    await tx.update(qrCampaigns).set({ status: input.status, updatedAt: new Date() }).where(eq(qrCampaigns.id, existing.id));
    await audit({ action: "qr_campaign.status_changed", entityType: "qr_campaign", entityId: existing.id, metadata: { from: existing.status, to: input.status }, tx });
    return { id: existing.id, status: input.status };
  });
}

// ---------------------------------------------------------------------------
// Short link /q/<code>
// ---------------------------------------------------------------------------

/** The campaign of a short link code, or null for a code that is not a campaign's. */
export async function resolveCampaignLink(code: string): Promise<CampaignLink | null> {
  const clean = code.trim().toLowerCase();
  if (!QR_CAMPAIGN_CODE_RE.test(clean)) return null;
  const [row] = await db
    .select({ id: qrCampaigns.id, code: qrCampaigns.code, status: qrCampaigns.status, landingPath: qrCampaigns.landingPath })
    .from(qrCampaigns)
    .where(eq(qrCampaigns.code, clean))
    .limit(1);
  return row ?? null;
}

/**
 * Where the short link sends the visitor: the campaign's page while it is safe and its switch is on (otherwise the
 * homepage), with UTM tags only for an active campaign.
 */
export async function campaignLandingPath(link: CampaignLink, channel: QrCampaignChannel): Promise<string> {
  const safe = safeLandingPath(link.landingPath);
  const feature = safe ? featureForPath(safe) : null;
  const path = safe && (!feature || (await featureOn(feature))) ? safe : "/";
  return link.status === "active" ? campaignLandingUrl(path, link.code, channel) : path;
}

/** Adds one to the day's count (a number only). False when not counted: a link preview or a repeat within the hour. */
export async function recordCampaignVisit(
  link: Pick<CampaignLink, "id">,
  channel: QrCampaignChannel,
  visitor: { ipHash: string | null; userAgent: string | null },
  now: Date = new Date(),
): Promise<boolean> {
  if (visitor.userAgent && PREVIEW_AGENT_RE.test(visitor.userAgent)) return false;
  if (visitor.ipHash) {
    const limit = await rateLimit(`qr:${link.id}:${visitor.ipHash}`, 1, VISIT_REPEAT_SECONDS);
    if (!limit.allowed) return false;
  }
  await db
    .insert(qrCampaignVisits)
    .values({ campaignId: link.id, day: todayInZone(VISIT_ZONE, now), channel, visits: 1 })
    .onConflictDoUpdate({ target: [qrCampaignVisits.campaignId, qrCampaignVisits.day, qrCampaignVisits.channel], set: { visits: sql`${qrCampaignVisits.visits} + 1`, updatedAt: now } });
  return true;
}

/** Days the vsg_cmp cookie lasts (qr_campaigns.cookie_days, 1..90). */
export async function campaignCookieDays(): Promise<number> {
  const days = await getSetting("qr_campaigns.cookie_days");
  return typeof days === "number" && Number.isFinite(days) ? Math.min(CAMPAIGN_COOKIE_MAX_DAYS, Math.max(1, Math.trunc(days))) : SETTINGS["qr_campaigns.cookie_days"].default;
}

// ---------------------------------------------------------------------------
// Results (CVs, bookings, call-backs after a campaign link)
// ---------------------------------------------------------------------------

async function resultTarget(kind: QrCampaignResultKind, code: string): Promise<Partial<Record<"cvSubmissionId" | "slotBookingId" | "callbackRequestId", string>> | null> {
  if (kind === "cv") {
    const [row] = await db.select({ id: cvSubmissions.id }).from(cvSubmissions).where(eq(cvSubmissions.code, code)).limit(1);
    return row ? { cvSubmissionId: row.id } : null;
  }
  if (kind === "booking") {
    const [row] = await db.select({ id: slotBookings.id }).from(slotBookings).where(eq(slotBookings.code, code)).limit(1);
    return row ? { slotBookingId: row.id } : null;
  }
  const [row] = await db.select({ id: callbackRequests.id }).from(callbackRequests).where(eq(callbackRequests.code, code)).limit(1);
  return row ? { callbackRequestId: row.id } : null;
}

/**
 * Counts one CV, booking or call-back (its reference code) for an active campaign (its short link code). Once per
 * record (partial unique index); false when nothing was added.
 */
export async function recordCampaignResult(kind: QrCampaignResultKind, code: string, campaignCode: string): Promise<boolean> {
  const [campaign] = await db
    .select({ id: qrCampaigns.id })
    .from(qrCampaigns)
    .where(and(eq(qrCampaigns.code, campaignCode), eq(qrCampaigns.status, "active")))
    .limit(1);
  if (!campaign) return false;
  const target = await resultTarget(kind, code);
  if (!target) return false;
  const inserted = await db
    .insert(qrCampaignResults)
    .values({ campaignId: campaign.id, kind, ...target })
    .onConflictDoNothing()
    .returning({ id: qrCampaignResults.id });
  return inserted.length > 0;
}

/**
 * Called right after a CV, booking or call-back is saved (send-cv/submit, bookSlotAction, requestCallbackAction).
 * Never throws (a failure is logged: the visitor's request already succeeded). Does nothing while
 * ops.qr_campaigns_results is off, for a dropped (spam) request (code null), without a valid vsg_cmp cookie or when
 * the campaign is not active. Reads `cookies()` itself when no cookie store is passed.
 */
export async function recordCampaignResultFromCookies(kind: QrCampaignResultKind, code: string | null, store?: CookieReader): Promise<void> {
  if (!code) return;
  try {
    if (!(await featureOn(QR_CAMPAIGNS_RESULTS_FEATURE))) return;
    const jar: CookieReader = store ?? (await cookies());
    const campaignCode = readCampaignCookie(jar.get(CAMPAIGN_COOKIE)?.value);
    if (!campaignCode) return;
    await recordCampaignResult(kind, code, campaignCode);
  } catch (error) {
    logger.warn("QR campaign result could not be counted", { error, kind });
  }
}
