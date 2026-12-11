import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";

export const alt = "Check your job offer before you sign. Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

/** English only, like /prepare: the social image does not change with ?lang=. */
export default function Image() {
  return landingOgImage({ eyebrow: "Free check for Gulf job offers", headline: ["Check your job offer", "before you sign"], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
