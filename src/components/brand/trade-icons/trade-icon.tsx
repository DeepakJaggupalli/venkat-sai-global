import { createElement } from "react";

import { tradeIcon, tradeIconForText } from "./index";

/**
 * Decorative trade icon (server- and client-safe), by trade slug or by free text ("6G Welder"). The trade name is
 * always written next to it, so the icon is hidden from screen readers.
 */
export function TradeIcon({ slug, text, className }: { slug?: string | null; text?: string; className?: string }) {
  // createElement: the icon comes from a static map, it is not created during render.
  return createElement(slug ? tradeIcon(slug) : tradeIconForText(text ?? ""), { "aria-hidden": true, className });
}
