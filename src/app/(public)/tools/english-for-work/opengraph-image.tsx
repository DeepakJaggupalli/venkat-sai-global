import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";

export const alt = "English for work: trade words with Hindi and Telugu meanings. Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return landingOgImage({ eyebrow: "Free for workers", headline: ["English for work", "words for your trade"], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
