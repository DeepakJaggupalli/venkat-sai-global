import type { ReactNode } from "react";

import { linkCheck } from "./server";

/**
 * Shows its children (a link or a block with one) only while the page `href` points to is switched on in Settings,
 * Modules (see featureForPath), so a switched-off feature never leaves a link to "page not found". Server components only.
 */
export async function IfLink({ href, children, fallback = null }: { href: string; children: ReactNode; fallback?: ReactNode }) {
  return (await linkCheck())(href) ? children : fallback;
}
