import { landingOgImage, OG_SIZE } from "@/components/public/seo-landing/og";
import { placeBySlug } from "@/modules/seo-landing/registry";

export const alt = "Jobs abroad for Indian workers: Venkat Sai Global";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ place: string }> }) {
  const { place } = await params;
  const found = placeBySlug(place);
  const name = found ? (found.city?.name ?? found.country.name) : "abroad";
  return landingOgImage({ eyebrow: "Overseas jobs · Free to apply", headline: [`Jobs in ${name}`, "for Indian workers"], footer: "Venkat Sai Global · Visakhapatnam, India" });
}
