import { LayoutGrid, type LucideIcon } from "lucide-react";

import { featureForPath } from "@/config/feature-paths";
import type { FeatureKey } from "@/config/features";
import { CURRENCY_CONVERTER_PATH, WORKER_TOOLS, WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

/** Quick links on the People Portal home (labels: worker-home `tools.<id>`), in display order. */
export const HOME_TOOL_IDS = ["hub", "offer_check", "ecr", "currency", "prepare", "practice_tests", "before_you_fly", "arabic", "call_back"] as const;
export type HomeToolId = (typeof HOME_TOOL_IDS)[number];

/** Tools about working abroad: not shown to minors (no overseas recruitment before 18). */
const ADULT_ONLY = new Set<HomeToolId>(["offer_check", "ecr", "currency", "before_you_fly", "arabic"]);

export type HomeTool = { id: HomeToolId; href: string; icon: LucideIcon };

const registry = new Map<string, (typeof WORKER_TOOLS)[number]>(WORKER_TOOLS.map((tool) => [tool.id, tool]));

/**
 * The worker tools to link from the home: each only while its own switch is on (`featureForPath`, the rule of the
 * /tools hub), the converter only while an exchange rate is set, overseas tools for adults only. Pages that take
 * `?lang=` open in the worker's language. Icons and paths come from the worker tools registry.
 */
export function homeTools(opts: { on: ReadonlySet<FeatureKey>; minor: boolean; hasRates: boolean; locale: string }): HomeTool[] {
  const tools: HomeTool[] = [];
  for (const id of HOME_TOOL_IDS) {
    if (opts.minor && ADULT_ONLY.has(id)) continue;
    const entry = id === "hub" ? { href: WORKER_TOOLS_PATH, icon: LayoutGrid, lang: true } : registry.get(id);
    if (!entry) continue;
    const key = featureForPath(entry.href);
    if (key && !opts.on.has(key)) continue;
    if (entry.href === CURRENCY_CONVERTER_PATH && !opts.hasRates) continue;
    tools.push({ id, href: entry.lang ? `${entry.href}?lang=${opts.locale}` : entry.href, icon: entry.icon });
  }
  return tools;
}
