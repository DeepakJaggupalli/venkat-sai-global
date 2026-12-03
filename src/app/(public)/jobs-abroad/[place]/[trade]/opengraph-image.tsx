import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";
import { countryBySlug, tradeBySlug } from "@/modules/seo-landing/registry";

export const alt = "Trade jobs abroad for Indian workers: Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ place: string; trade: string }> }) {
  const { place, trade } = await params;
  const country = countryBySlug(place);
  const t = tradeBySlug(trade);
  return landingOgImage({ eyebrow: "Overseas jobs · Free to apply", headline: [`${t?.name ?? "Trade"} jobs`, `in ${country?.name ?? "the Gulf"}`], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
