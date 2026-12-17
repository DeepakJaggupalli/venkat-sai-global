import Image from "next/image";

import { cn } from "@/lib/utils";
import type { SiteLogoData } from "@/modules/site-look/types";

import { Logo } from "./logo";

export type { SiteLogoData } from "@/modules/site-look/types";

/**
 * The website logo: the image uploaded on the Website look page (switch site.custom_logo), else the standard SVG
 * logo with the same classes. Size it by height (`h-8 w-auto`); the uploaded image keeps its own shape and is
 * at most 12rem wide, so a very wide file cannot push the header buttons off a phone screen.
 * `decorative` inside a link or heading that already names the business (the header and footer links do), so a
 * screen reader does not read the name twice; otherwise the saved text alternative is used.
 * Media files are served as ready-made variants by the files module, hence `unoptimized` (as CmsImage).
 */
export function SiteLogo({ logo, decorative = false, className }: { logo?: SiteLogoData | null; decorative?: boolean; className?: string }) {
  if (!logo) return <Logo decorative={decorative} className={className} />;
  return <Image src={logo.url} alt={decorative ? "" : logo.alt} width={logo.width} height={logo.height} unoptimized className={cn("max-w-48 shrink-0 object-contain object-left", className)} />;
}
