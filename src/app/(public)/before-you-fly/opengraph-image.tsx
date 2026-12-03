import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";

export const alt = "Before you fly: a checklist for your job abroad. Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return landingOgImage({ eyebrow: "Checklist for Gulf jobs", headline: ["Before you fly", "for your job abroad"], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
