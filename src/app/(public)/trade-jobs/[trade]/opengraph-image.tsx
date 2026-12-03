import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";
import { tradeBySlug } from "@/modules/seo-landing/registry";

export const alt = "Trade jobs abroad for Indian workers: Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ trade: string }> }) {
  const { trade } = await params;
  const t = tradeBySlug(trade);
  return landingOgImage({ eyebrow: "Overseas jobs · Free to apply", headline: [`${t?.name ?? "Trade"} jobs`, "abroad"], footer: "Venkat Sai Global · Gulf and Europe · Visakhapatnam, India" });
}
