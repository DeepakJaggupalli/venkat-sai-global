import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";

export const alt = "Free practice tests for trade workers: Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return landingOgImage({ eyebrow: "Free practice tests", headline: ["Practise for", "your trade test"], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
