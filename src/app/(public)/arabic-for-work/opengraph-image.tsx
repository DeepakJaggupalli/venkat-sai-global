import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";

export const alt = "Arabic for work: phrases for Gulf jobs, with sound guides in Telugu and Hindi. Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return landingOgImage({ eyebrow: "Phrasebook for Gulf jobs", headline: ["Arabic for work", "phrases for your job"], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
