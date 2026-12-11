import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";

export const alt = "Get ready for your interview and trade test. Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

/** English only, like the practice tests: the social image does not change with ?lang=. */
export default function Image() {
  return landingOgImage({ eyebrow: "Free guide for Gulf jobs", headline: ["Get ready for your", "interview and trade test"], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
