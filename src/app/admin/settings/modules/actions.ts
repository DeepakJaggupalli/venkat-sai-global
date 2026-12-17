"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { FEATURE_AREA_IDS, FEATURE_AREAS, featuresInArea } from "@/config/feature-meta";
import { FEATURES, type FeatureKey } from "@/config/features";
import { SETTINGS } from "@/config/settings";
import { PORTALS } from "@/db/schema/_constants";
import { ActionError, createAction, createFormAction, ok } from "@/lib/actions";
import { f } from "@/lib/validation";
import { audit } from "@/modules/audit";
import { requireStaff } from "@/modules/identity/authz";
import { getFeatureFlagRow, getSetting, listFeatureFlags, setFeatureFlag, setSetting } from "@/modules/settings";

const flagKey = z.string().refine((k): k is FeatureKey => k in FEATURES, "Unknown module");

function refresh() {
  // Portal layouts and navigation read flags on every request; refresh the whole app tree.
  revalidatePath("/", "layout");
}

export const setFlagEnabledAction = createAction(z.object({ key: flagKey, enabled: z.boolean() }), async ({ key, enabled }) => {
  const ctx = await requireStaff("settings.flags");
  const k = key as FeatureKey;
  const before = (await listFeatureFlags()).find((x) => x.key === k);
  if (before && before.enabled === enabled) return ok(undefined, "No change");
  await setFeatureFlag(k, enabled, ctx.user.id);
  await audit({ action: "feature_flag.updated", entityType: "feature_flag", entityId: k, metadata: { name: FEATURES[k].name, from: before?.enabled ?? null, to: enabled } });
  refresh();
  return ok(undefined, `${FEATURES[k].name} switched ${enabled ? "on" : "off"}`);
});

export const saveFlagRulesAction = createFormAction(
  z.object({
    key: flagKey,
    portals: f.stringArray().pipe(z.array(z.enum(PORTALS)).max(PORTALS.length)),
    staffOnly: f.bool(),
  }),
  async ({ key, portals, staffOnly }) => {
    const ctx = await requireStaff("settings.flags");
    const k = key as FeatureKey;
    const row = await getFeatureFlagRow(k);
    const enabled = row ? row.enabled : FEATURES[k].default;
    const existing = (row?.rules ?? {}) as { orgIds?: unknown };
    const rules: Record<string, unknown> = {};
    if (portals.length) rules.portals = [...new Set(portals)];
    if (staffOnly) rules.staffOnly = true;
    if (Array.isArray(existing.orgIds) && existing.orgIds.length) rules.orgIds = existing.orgIds;
    if (JSON.stringify(rules).length > 4000) throw new ActionError("Too many rules.");
    await setFeatureFlag(k, enabled, ctx.user.id, rules);
    await audit({ action: "feature_flag.rules_updated", entityType: "feature_flag", entityId: k, metadata: { name: FEATURES[k].name, portals, staffOnly } });
    refresh();
    return ok(undefined, "Rules saved");
  },
);

/** Switch-friendly signature: bind the key on the server, the switch supplies the new state. */
export async function toggleFlagAction(key: string, enabled: boolean) {
  return setFlagEnabledAction({ key, enabled });
}

/** Turn every switch of one area on or off: one write and one audit row per switch that changes. */
export const setAreaEnabledAction = createAction(z.object({ area: z.enum(FEATURE_AREA_IDS), enabled: z.boolean() }), async ({ area, enabled }) => {
  const ctx = await requireStaff("settings.flags");
  const keys = new Set(featuresInArea(area));
  const changing = (await listFeatureFlags()).filter((x) => keys.has(x.key) && x.enabled !== enabled);
  if (!changing.length) return ok(undefined, "No change");
  for (const flag of changing) {
    await setFeatureFlag(flag.key, enabled, ctx.user.id);
    await audit({ action: "feature_flag.updated", entityType: "feature_flag", entityId: flag.key, metadata: { name: flag.name, area, from: flag.enabled, to: enabled } });
  }
  refresh();
  const label = FEATURE_AREAS[area].label;
  return ok(undefined, `${label}: ${changing.length} switch${changing.length === 1 ? "" : "es"} turned ${enabled ? "on" : "off"}`);
});

/** Text shown when someone sends a form for a switched-off service (`assertFeature`). */
export const saveOffMessageAction = createFormAction(z.object({ message: z.string().trim().min(1, "Enter a message").max(200) }), async ({ message }) => {
  const ctx = await requireStaff("settings.flags");
  const before = await getSetting("features.off_message");
  if (before === message) return ok(undefined, "No change");
  await setSetting("features.off_message", message, ctx.user.id);
  await audit({
    action: "settings.updated",
    entityType: "platform_setting",
    entityId: "features.off_message",
    metadata: { group: "Modules", label: SETTINGS["features.off_message"].label, from: before, to: message },
  });
  revalidatePath("/admin/settings/modules");
  return ok(undefined, "Message saved");
});
