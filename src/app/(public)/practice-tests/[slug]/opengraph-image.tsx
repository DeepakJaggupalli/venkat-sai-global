import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";
import { practiceTestBySlug } from "@/modules/practice-tests/content";

export const alt = "Free trade practice test with answers: Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const test = practiceTestBySlug(slug);
  return landingOgImage({ eyebrow: "Free practice test", headline: [test?.name ?? "Trade", "practice test"], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
