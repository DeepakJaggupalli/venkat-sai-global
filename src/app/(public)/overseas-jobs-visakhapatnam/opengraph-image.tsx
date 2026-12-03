import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";

export const alt = "Overseas jobs from Visakhapatnam: Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return landingOgImage({ eyebrow: "Overseas jobs · Free to apply", headline: ["Overseas jobs", "from Visakhapatnam"], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
