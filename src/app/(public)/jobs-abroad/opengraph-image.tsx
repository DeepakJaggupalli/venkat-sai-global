import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";

export const alt = "Jobs abroad for Indian workers: Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return landingOgImage({ eyebrow: "Overseas jobs · Free to apply", headline: ["Jobs abroad", "for Indian workers"], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
