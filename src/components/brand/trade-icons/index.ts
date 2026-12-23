/**
 * Trade icon lookup (client-safe). Trades are the landing-page trades (`TRADES` in the seo-landing registry); free
 * text such as "6G Welder" or "Pipe Fitter (IBR)" is matched with the same poster keywords. Every TRADES slug must
 * have an entry in TRADE_ICONS (see README.md); anything unknown gets the generic toolbox.
 */
import type { LucideIcon } from "lucide-react";

import { keywordMatches, TRADES } from "@/modules/seo-landing/registry";

import {
  TradeCarpenterIcon,
  TradeDriverIcon,
  TradeElectricianIcon,
  TradeFabricatorIcon,
  TradeGeneralHelperIcon,
  TradeGenericIcon,
  TradeHeavyEquipmentOperatorIcon,
  TradeHvacTechnicianIcon,
  TradeMasonIcon,
  TradeNdtTechnicianIcon,
  TradePainterBlasterIcon,
  TradePipeFitterIcon,
  TradePlumberIcon,
  TradeQaQcInspectorIcon,
  TradeRiggerIcon,
  TradeScaffolderIcon,
  TradeSteelFixerIcon,
  TradeStructuralFitterIcon,
  TradeWelderIcon,
} from "./icons";

export { TradeGenericIcon };

/** One icon per trade slug. */
export const TRADE_ICONS: Readonly<Record<string, LucideIcon>> = {
  welder: TradeWelderIcon,
  "pipe-fitter": TradePipeFitterIcon,
  fabricator: TradeFabricatorIcon,
  "structural-fitter": TradeStructuralFitterIcon,
  electrician: TradeElectricianIcon,
  rigger: TradeRiggerIcon,
  scaffolder: TradeScaffolderIcon,
  plumber: TradePlumberIcon,
  driver: TradeDriverIcon,
  "general-helper": TradeGeneralHelperIcon,
  carpenter: TradeCarpenterIcon,
  mason: TradeMasonIcon,
  "steel-fixer": TradeSteelFixerIcon,
  "painter-blaster": TradePainterBlasterIcon,
  "hvac-technician": TradeHvacTechnicianIcon,
  "heavy-equipment-operator": TradeHeavyEquipmentOperatorIcon,
  "qa-qc-inspector": TradeQaQcInspectorIcon,
  "ndt-technician": TradeNdtTechnicianIcon,
};

/** The icon for a trade slug (generic toolbox when the slug is unknown). */
export function tradeIcon(slug: string | null | undefined): LucideIcon {
  return (slug && TRADE_ICONS[slug]) || TradeGenericIcon;
}

/**
 * The trade slug named in free text, or null. The longest matching poster keyword wins, so "Welding inspector" is
 * QA/QC (not welder); equal lengths keep the TRADES order.
 */
export function tradeSlugForText(text: string): string | null {
  let best: { slug: string; length: number } | null = null;
  for (const trade of TRADES) {
    for (const keyword of trade.posterKeywords) {
      if (keyword.length > (best?.length ?? 0) && keywordMatches(text, [keyword])) best = { slug: trade.slug, length: keyword.length };
    }
  }
  return best?.slug ?? null;
}

/**
 * The trade named by the first text that names one, or null: e.g. a job's category, then its title ("Construction"
 * names no trade, "6G Welder" does). Empty and missing texts are skipped.
 */
export function tradeSlugForTexts(...texts: readonly (string | null | undefined)[]): string | null {
  for (const text of texts) {
    const slug = text?.trim() ? tradeSlugForText(text) : null;
    if (slug) return slug;
  }
  return null;
}

/** The icon for a free-text trade ("6G Welder", "Gas Cutter"); no match = the generic toolbox. */
export function tradeIconForText(text: string): LucideIcon {
  return tradeIcon(tradeSlugForText(text));
}
