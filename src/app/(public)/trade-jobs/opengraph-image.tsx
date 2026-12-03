import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";

export const alt = "Trade jobs abroad: Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return landingOgImage({ eyebrow: "Overseas jobs · Free to apply", headline: ["Trade jobs", "abroad"], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
