import { FEATURE_AREAS, FEATURE_META, featureShortName } from "@/config/feature-meta";
import { pathsForFeature } from "@/config/feature-paths";
import { FEATURES, type FeatureKey } from "@/config/features";
import { NAVIGATION, PORTAL_LABEL, type PortalKey } from "@/config/navigation";
import { PORTAL_GUIDES, type GuidePortalKey } from "@/config/portal-guides";
import { EVENT_FEATURES } from "@/modules/notifications/event-features";
import { NOTIFICATION_EVENTS, type NotificationEvent } from "@/modules/notifications/events";
import { RECURRING_TASKS } from "@/server/tasks/schedule";

/**
 * What each switch controls, derived from the registries (no hand copies): public pages from feature-paths,
 * menu links from NAVIGATION, background tasks from RECURRING_TASKS, notifications from EVENT_FEATURES,
 * help guide sections from PORTAL_GUIDES, plus the few hand-listed items in FEATURE_META.controls.
 * Registries filled by other work in progress may still be partly empty: missing entries simply show nothing.
 */
export type FeatureControls = {
  pages: string[];
  menu: string[];
  tasks: string[];
  notifications: string[];
  guides: string[];
  other: string[];
};

export const CONTROL_LABELS: { key: keyof FeatureControls; label: string }[] = [
  { key: "pages", label: "Pages" },
  { key: "menu", label: "Menu links" },
  { key: "tasks", label: "Background tasks" },
  { key: "notifications", label: "Notifications" },
  { key: "guides", label: "Help guide sections" },
  { key: "other", label: "Also on" },
];

function push(map: Map<FeatureKey, FeatureControls>, key: FeatureKey | undefined, field: keyof FeatureControls, value: string) {
  if (!key) return;
  const entry = map.get(key);
  if (entry && !entry[field].includes(value)) entry[field].push(value);
}

let cached: Map<FeatureKey, FeatureControls> | null = null;

export function featureControls(): Map<FeatureKey, FeatureControls> {
  if (cached) return cached;
  const map = new Map<FeatureKey, FeatureControls>();
  for (const key of Object.keys(FEATURES) as FeatureKey[]) {
    map.set(key, { pages: pathsForFeature(key), menu: [], tasks: [], notifications: [], guides: [], other: [...(FEATURE_META[key].controls ?? [])] });
  }
  for (const portal of Object.keys(NAVIGATION) as PortalKey[]) {
    for (const section of NAVIGATION[portal]) {
      for (const item of section.items) push(map, item.feature, "menu", `${PORTAL_LABEL[portal]}: ${item.title}`);
    }
  }
  for (const task of RECURRING_TASKS) push(map, task.feature, "tasks", task.description);
  for (const [event, key] of Object.entries(EVENT_FEATURES) as [NotificationEvent, FeatureKey | undefined][]) {
    push(map, key, "notifications", NOTIFICATION_EVENTS[event]?.label ?? event);
  }
  for (const portal of Object.keys(PORTAL_GUIDES) as GuidePortalKey[]) {
    for (const section of PORTAL_GUIDES[portal].sections) push(map, section.feature, "guides", `${PORTAL_LABEL[portal]} guide: ${section.topic}`);
  }
  cached = map;
  return map;
}

export function controlCount(c: FeatureControls): number {
  return CONTROL_LABELS.reduce((n, { key }) => n + c[key].length, 0);
}

/** Everything the search box matches: name, key, description, area and controls. */
export function searchText(key: FeatureKey): string {
  const meta = FEATURE_META[key];
  const c = featureControls().get(key);
  return [FEATURES[key].name, featureShortName(key), key, meta.description, FEATURE_AREAS[meta.area].label, ...(c ? CONTROL_LABELS.flatMap(({ key: f }) => c[f]) : [])]
    .join(" ")
    .toLowerCase();
}
