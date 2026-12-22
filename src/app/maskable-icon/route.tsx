import { ImageResponse } from "next/og";

import { getLogoDataUri } from "@/components/brand/logo-svg";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * GET /maskable-icon (site.app_shortcuts): 512x512 app icon for Android masks (circle, squircle). The brand mark of
 * src/app/icon.tsx centred on its near-black tile colour, kept inside the 80% safe zone (a 280px square fits the 409px
 * circle), so no mask cuts it. 404 while the switch is off (the manifest then does not list it).
 */
export const dynamic = "force-dynamic";

const SIZE = 512;
const MARK = 280;

export async function GET() {
  if (await featureOff("site.app_shortcuts")) return new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });
  return new ImageResponse(
    (
      // ImageResponse (Satori) takes inline styles only.
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#0A0A0B" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={getLogoDataUri({ layout: "mark", height: MARK })} width={MARK} height={MARK} alt="" />
      </div>
    ),
    { width: SIZE, height: SIZE, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
