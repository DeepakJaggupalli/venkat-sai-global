import "server-only";

import { eq } from "drizzle-orm";
import { cache } from "react";

import { featureParents } from "@/config/feature-meta";
import { FEATURES, type FeatureKey } from "@/config/features";
import { SETTINGS, type SettingKey, type SettingValue } from "@/config/settings";
import { db } from "@/db";
import { featureFlags, platformSettings } from "@/db/schema";
import type { Portal } from "@/db/schema/_constants";

/**
 * Platform settings and feature flags.
 * Reads are memoised per request; writes are audited by the caller (admin settings actions).
 */

const loadSettings = cache(async () => {
  const rows = await db.select({ key: platformSettings.key, value: platformSettings.value }).from(platformSettings);
  return new Map(rows.map((r) => [r.key, r.value]));
});

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const map = await loadSettings();
  return (map.has(key) ? map.get(key) : SETTINGS[key].default) as SettingValue<K>;
}

export async function getSettings<K extends SettingKey>(keys: K[]): Promise<{ [P in K]: SettingValue<P> }> {
  const map = await loadSettings();
  return Object.fromEntries(keys.map((k) => [k, map.has(k) ? map.get(k) : SETTINGS[k].default])) as { [P in K]: SettingValue<P> };
}

export async function setSetting<K extends SettingKey>(key: K, value: SettingValue<K>, updatedByUserId: string | null): Promise<void> {
  await db
    .insert(platformSettings)
    .values({ key, value: value as unknown, updatedByUserId, description: SETTINGS[key].label })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value: value as unknown, updatedByUserId, updatedAt: new Date() } });
}

const loadFlags = cache(async () => {
  const rows = await db.select().from(featureFlags);
  return new Map(rows.map((r) => [r.key, r]));
});

export type FlagContext = { portal?: Portal; organizationId?: string; isStaff?: boolean };

type FlagRow = typeof featureFlags.$inferSelect;
type FlagRules = { portals?: string[]; orgIds?: string[]; staffOnly?: boolean };

/** The switch's own stored state (default when no row), with its rules applied when a context is given. */
function ownState(row: FlagRow | undefined, key: FeatureKey, ctx: FlagContext | null): boolean {
  if (!row) return FEATURES[key]?.default ?? false;
  if (!row.enabled) return false;
  if (!ctx) return true;
  const rules = (row.rules ?? {}) as FlagRules;
  if (rules.staffOnly && !ctx.isStaff) return false;
  if (rules.portals?.length && ctx.portal && !rules.portals.includes(ctx.portal)) return false;
  if (rules.orgIds?.length && ctx.organizationId && !rules.orgIds.includes(ctx.organizationId)) return false;
  return true;
}

/** On only while the switch and every parent switch (src/config/feature-meta.ts) are on. `visited` guards against cycles. */
function stateWithParents(map: Map<string, FlagRow>, key: FeatureKey, ctx: FlagContext | null, visited: Set<FeatureKey>): boolean {
  if (visited.has(key)) return true;
  visited.add(key);
  if (!(key in FEATURES) || !ownState(map.get(key), key, ctx)) return false;
  return featureParents(key).every((parent) => stateWithParents(map, parent, ctx, visited));
}

/**
 * Is a module/feature enabled? Unknown keys are false.
 * Optional rules on a flag row: { portals?: Portal[], orgIds?: string[], staffOnly?: boolean }.
 * A switch counts as off while any of its parent switches is off (same context).
 */
export async function isFeatureEnabled(key: FeatureKey, ctx: FlagContext = {}): Promise<boolean> {
  const map = await loadFlags();
  return stateWithParents(map, key, ctx, new Set());
}

/** Stored state of every switch (`enabled`), plus `effective`: on with every parent on (rules not applied). */
export async function listFeatureFlags() {
  const map = await loadFlags();
  return (Object.keys(FEATURES) as FeatureKey[]).map((key) => {
    const row = map.get(key);
    return {
      key,
      name: FEATURES[key].name,
      category: FEATURES[key].category,
      enabled: row ? row.enabled : FEATURES[key].default,
      effective: stateWithParents(map, key, null, new Set()),
      rules: row?.rules ?? {},
      isDefault: !row,
      updatedAt: row?.updatedAt ?? null,
      updatedByUserId: row?.updatedByUserId ?? null,
    };
  });
}

export async function setFeatureFlag(key: FeatureKey, enabled: boolean, updatedByUserId: string | null, rules?: Record<string, unknown>) {
  const meta = FEATURES[key];
  await db
    .insert(featureFlags)
    .values({ key, enabled, name: meta.name, category: meta.category, rules: rules ?? {}, updatedByUserId })
    .onConflictDoUpdate({
      target: featureFlags.key,
      set: { enabled, ...(rules ? { rules } : {}), updatedByUserId, updatedAt: new Date() },
    });
}

/** Convenience for portal layouts: 404-style gate handled by caller. */
export async function getFeatureFlagRow(key: FeatureKey) {
  const rows = await db.select().from(featureFlags).where(eq(featureFlags.key, key)).limit(1);
  return rows[0] ?? null;
}
