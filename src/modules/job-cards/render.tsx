import "server-only";

import { ImageResponse } from "next/og";
import { toDataURL } from "qrcode";

import { BRAND_COLORS, LOCKUP_WIDTH, MARK_SIZE } from "@/components/brand/logo-geometry";
import { getLogoDataUri } from "@/components/brand/logo-svg";
import { SOCIAL_IMAGE_PIXELS } from "@/modules/social/images";

import { jobCardFileName, jobCardScale, jobCardTitleSize, jobCardTradeSize, type JobCardSize } from "./layout";
import type { JobCardData } from "./service";

/**
 * The job card picture (PNG) in the brand look of the site's social previews (og.tsx): white, near-black and the one
 * accent (AA text colours only). Made on request and never stored. Pay is drawn exactly as the poster has it.
 * next/og draws only inline style objects, so this file is the one place with style props.
 */

const INK = BRAND_COLORS.navy;
const ACCENT_TEXT = BRAND_COLORS.tealStrong;
const ACCENT_FILL = BRAND_COLORS.teal;
/** Muted text, 6:1 on white (as og.tsx). */
const MUTED = "#5B6170";
const SOFT = "#F0F9FF";
const LINE = "#E4E7EC";

export async function renderJobCard(data: JobCardData, size: JobCardSize, opts: { download?: boolean } = {}): Promise<ImageResponse> {
  const { width, height } = SOCIAL_IMAGE_PIXELS[size];
  const scale = jobCardScale(size);
  const px = (n: number) => Math.round(n * scale);
  const tradeLines = data.trades.map((t) => (t.pay ? `${t.trade} - ${t.pay}` : t.trade));
  const tradeSize = jobCardTradeSize(tradeLines, size);
  const qrSize = size === "story" ? 300 : 220;
  const qrImage = data.qr ? await toDataURL(data.qr.url, { margin: 1, width: qrSize * 2, errorCorrectionLevel: "M" }) : null;
  const logoHeight = px(56);

  const headers: Record<string, string> = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (opts.download) headers["Content-Disposition"] = `attachment; filename="${jobCardFileName(data.slug, size)}"`;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: `${px(64)}px ${px(72)}px`, background: BRAND_COLORS.white, color: INK, fontFamily: "sans-serif" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain img elements */}
        <img src={getLogoDataUri({ layout: "full", height: logoHeight })} width={Math.round((LOCKUP_WIDTH * logoHeight) / MARK_SIZE)} height={logoHeight} alt="" />

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: px(14), fontSize: px(26), fontWeight: 600, letterSpacing: 3, textTransform: "uppercase", color: ACCENT_TEXT }}>
            <div style={{ width: px(12), height: px(12), borderRadius: px(12), background: ACCENT_FILL }} />
            {data.eyebrow}
          </div>
          <div style={{ display: "flex", fontSize: jobCardTitleSize(data.title, size), fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, marginTop: px(18) }}>{data.title}</div>
          {data.trades.length ? (
            <div style={{ display: "flex", flexDirection: "column", gap: px(10), marginTop: px(30), fontSize: tradeSize, lineHeight: 1.2 }}>
              {data.trades.map((t, i) => (
                <div key={`${t.trade}-${i}`} style={{ display: "flex", flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 700 }}>{t.trade}</span>
                  {t.pay ? <span style={{ whiteSpace: "pre-wrap" }}>{` - ${t.pay}`}</span> : null}
                </div>
              ))}
              {data.moreTrades ? <div style={{ display: "flex", color: MUTED }}>and more on our website</div> : null}
            </div>
          ) : null}
          {data.applyBy ? <div style={{ display: "flex", marginTop: px(24), fontSize: px(28), fontWeight: 600 }}>{`Apply by ${data.applyBy}`}</div> : null}
        </div>

        <div style={{ display: "flex", alignItems: "flex-end", gap: px(36) }}>
          <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: px(16) }}>
            <div style={{ display: "flex", padding: `${px(18)}px ${px(22)}px`, background: SOFT, borderLeft: `${px(8)}px solid ${ACCENT_FILL}`, fontSize: px(26), fontWeight: 700, lineHeight: 1.3 }}>{data.noFeeLine}</div>
            {data.registrationLine ? <div style={{ display: "flex", fontSize: px(20), color: MUTED, lineHeight: 1.3 }}>{data.registrationLine}</div> : null}
            {qrImage ? null : <div style={{ display: "flex", fontSize: px(24), fontWeight: 700, color: ACCENT_TEXT, wordBreak: "break-all" }}>{`Details: ${data.webAddress}`}</div>}
            <div style={{ display: "flex", fontSize: px(22), fontWeight: 600, color: INK }}>{data.footerLine}</div>
          </div>
          {data.qr && qrImage ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: qrSize + px(24), gap: px(8) }}>
              <div style={{ display: "flex", fontSize: px(20), fontWeight: 600 }}>Scan for details</div>
              <div style={{ display: "flex", padding: px(10), border: `2px solid ${LINE}`, borderRadius: px(12), background: BRAND_COLORS.white }}>
                {/* eslint-disable-next-line @next/next/no-img-element -- next/og draws plain img elements */}
                <img src={qrImage} width={qrSize} height={qrSize} alt="" />
              </div>
              <div style={{ display: "flex", fontSize: px(18), color: MUTED, textAlign: "center", wordBreak: "break-all" }}>{data.qr.address}</div>
            </div>
          ) : null}
        </div>
      </div>
    ),
    { width, height, headers },
  );
}
