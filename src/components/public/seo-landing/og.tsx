import { ImageResponse } from "next/og";

import { LOCKUP_WIDTH, MARK_SIZE } from "@/components/brand/logo-geometry";
import { getLogoDataUri } from "@/components/brand/logo-svg";

export const OG_SIZE = { width: 1200, height: 630 };

/** Social preview for a landing page, in the style of the site's default image: logo, eyebrow, big headline, footer line. */
export function landingOgImage({ eyebrow, headline, footer }: { eyebrow: string; headline: string[]; footer: string }): ImageResponse {
  const long = headline.join(" ").length > 34;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "72px 80px", background: "#FFFFFF", color: "#0A0A0B", fontFamily: "sans-serif" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={getLogoDataUri({ layout: "full", height: 64 })} width={Math.round((LOCKUP_WIDTH * 64) / MARK_SIZE)} height={64} alt="" />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 24, fontWeight: 600, letterSpacing: 3, textTransform: "uppercase", color: "#0369A1" }}>
            <div style={{ width: 12, height: 12, borderRadius: 12, background: "#0EA5E9" }} />
            {eyebrow}
          </div>
          <div style={{ display: "flex", flexDirection: "column", fontSize: long ? 76 : 92, fontWeight: 800, lineHeight: 1.04, letterSpacing: -3, marginTop: 24 }}>
            {headline.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 26, color: "#5B6170" }}>{footer}</div>
      </div>
    ),
    OG_SIZE,
  );
}
