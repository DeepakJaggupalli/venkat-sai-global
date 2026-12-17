import "server-only";

import { and, count, desc, eq, inArray, type SQL } from "drizzle-orm";
import { z } from "zod";

import { FEATURE_AREA_IDS, featuresInArea } from "@/config/feature-meta";
import { FEATURES, type FeatureKey } from "@/config/features";
import { db } from "@/db";
import { auditLogs, users } from "@/db/schema";
import { paginated, type PageQuery } from "@/lib/http";

export const featureKeySchema = z.string().refine((k): k is FeatureKey => k in FEATURES, "Unknown module");

/** Modules page filters (GET). Anything invalid falls back to "no filter". */
export const modulesFilterSchema = z.object({
  q: z.string().trim().max(120).optional().catch(undefined),
  show: z.enum(["off"]).optional().catch(undefined),
});

/** History page filters (GET). */
export const historyFilterSchema = z.object({
  key: featureKeySchema.optional().catch(undefined),
  area: z.enum(FEATURE_AREA_IDS).optional().catch(undefined),
});

/** Display names of the staff who last changed switches (display name only). */
export async function userNames(ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((v): v is string => Boolean(v)))];
  if (!unique.length) return new Map();
  const rows = await db.select({ id: users.id, name: users.displayName }).from(users).where(inArray(users.id, unique));
  return new Map(rows.map((r) => [r.id, r.name]));
}

export type FlagHistoryRow = {
  id: number;
  occurredAt: Date;
  action: string;
  key: string;
  actorType: string;
  actorName: string | null;
  metadata: Record<string, unknown>;
};

/** Switch changes from the audit log (entity "feature_flag"), newest first. */
export async function listFlagHistory(filter: z.infer<typeof historyFilterSchema>, page: PageQuery) {
  const where: SQL[] = [eq(auditLogs.entityType, "feature_flag")];
  if (filter.key) where.push(eq(auditLogs.entityId, filter.key));
  else if (filter.area) where.push(inArray(auditLogs.entityId, featuresInArea(filter.area)));
  const condition = and(...where);
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: auditLogs.id,
        occurredAt: auditLogs.occurredAt,
        action: auditLogs.action,
        key: auditLogs.entityId,
        actorType: auditLogs.actorType,
        actorName: users.displayName,
        metadata: auditLogs.metadata,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorUserId))
      .where(condition)
      .orderBy(desc(auditLogs.occurredAt), desc(auditLogs.id))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ total: count() }).from(auditLogs).where(condition),
  ]);
  const items: FlagHistoryRow[] = rows.map((r) => ({ ...r, key: r.key ?? "" }));
  return paginated(items, totals[0]?.total ?? 0, page);
}
