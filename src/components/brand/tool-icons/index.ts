/**
 * Tool icon lookup for the worker tools hub (client-safe). Only the tools whose own drawing adds something have one;
 * every other tool keeps its lucide icon from `WORKER_TOOLS` (the fallback, also the look while `site.tool_icons` is
 * off). See README.md.
 */
import type { LucideIcon } from "lucide-react";

import type { WorkerToolId } from "@/modules/worker-tools/registry";

import {
  ToolBeforeYouFlyIcon,
  ToolCompareOffersIcon,
  ToolCurrencyIcon,
  ToolCvMakerIcon,
  ToolEcrIcon,
  ToolOfferCheckIcon,
  ToolPhotoCheckIcon,
  ToolTimeIcon,
  ToolVerifyStaffIcon,
  ToolWorkEnglishIcon,
} from "./icons";

/** Our own icon per tool id (tools left out keep their lucide icon). */
export const TOOL_ICONS: Readonly<Partial<Record<WorkerToolId, LucideIcon>>> = {
  ecr: ToolEcrIcon,
  offer_check: ToolOfferCheckIcon,
  compare_offers: ToolCompareOffersIcon,
  verify_staff: ToolVerifyStaffIcon,
  currency: ToolCurrencyIcon,
  time: ToolTimeIcon,
  photo_check: ToolPhotoCheckIcon,
  before_you_fly: ToolBeforeYouFlyIcon,
  work_english: ToolWorkEnglishIcon,
  cv_maker: ToolCvMakerIcon,
};

/** The tool's own icon, or `fallback` (its lucide icon) when it has none. */
export function toolIcon(id: WorkerToolId, fallback: LucideIcon): LucideIcon {
  return TOOL_ICONS[id] ?? fallback;
}
