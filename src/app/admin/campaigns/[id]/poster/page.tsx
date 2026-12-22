import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { BRAND } from "@/config/site";
import { SETTINGS } from "@/config/settings";
import { requireStaff } from "@/modules/identity/authz";
import { campaignAdminPath, DEFAULT_POSTER_LINE, QR_CAMPAIGN_STATUS_LABELS, QR_CAMPAIGNS_FEATURE, QR_CAMPAIGNS_LINKS_FEATURE, QR_CAMPAIGNS_POSTER_FEATURE, QR_CAMPAIGNS_VIEW } from "@/modules/qr-campaigns/labels";
import { campaignLinkUrl, campaignQrDataUrl } from "@/modules/qr-campaigns/qr";
import { getCampaign } from "@/modules/qr-campaigns/queries";
import { isCampaignId } from "@/modules/qr-campaigns/schemas";
import { getSettings } from "@/modules/settings";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "QR poster" };

const STICKERS = 12;

/** Only the poster and the sticker sheet are printed (the Command Centre shell and these controls are hidden on paper). */
const PRINT_CSS = `@media print {
  @page { size: A4; margin: 12mm; }
  body * { visibility: hidden !important; }
  #qr-print, #qr-print * { visibility: visible !important; }
  #qr-print { position: absolute; left: 0; top: 0; width: 100%; }
  #qr-print section { border: 0 !important; box-shadow: none !important; }
}`;

/**
 * /admin/campaigns/<id>/poster (ops.qr_campaigns_poster, content.view): an A4 poster with the campaign's QR code,
 * its short link, the poster line (qr_campaigns.poster_line) and the no-fee line (social.no_fee_line), then a sheet of
 * 12 small stickers. Nothing else is printed: no salaries, no promises.
 */
export default async function QrCampaignPosterPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff(QR_CAMPAIGNS_VIEW);
  await requireFeature(QR_CAMPAIGNS_FEATURE, QR_CAMPAIGNS_POSTER_FEATURE);
  const { id } = await params;
  if (!isCampaignId(id)) notFound();
  const campaign = await getCampaign(staff, id);
  if (!campaign) notFound();

  const [qr, settings] = await Promise.all([campaignQrDataUrl(campaign.code), getSettings(["qr_campaigns.poster_line", "social.no_fee_line"])]);
  const linkUrl = campaignLinkUrl(campaign.code);
  const linkText = linkUrl.replace(/^https?:\/\//, "");
  const posterLine = settings["qr_campaigns.poster_line"]?.trim() || DEFAULT_POSTER_LINE;
  const noFeeLine = settings["social.no_fee_line"]?.trim() || SETTINGS["social.no_fee_line"].default;
  const qrAlt = `QR code for ${linkUrl}`;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <style>{PRINT_CSS}</style>
      <PageHeader
        title="QR poster"
        backLink={{ href: campaignAdminPath(campaign.id), label: `Back to ${campaign.name}` }}
        description="Print on A4. The first page is the poster; the second is a sheet of 12 stickers to cut out. Scans count for this campaign."
        actions={<PrintButton label="Print poster and stickers" />}
      />
      <FeatureOffNotice feature={QR_CAMPAIGNS_LINKS_FEATURE} />
      {campaign.status === "active" ? null : (
        <Callout tone="warning" title={`This campaign is ${QR_CAMPAIGN_STATUS_LABELS[campaign.status].toLowerCase()}`}>
          The QR code still opens the page, but nothing is counted until the campaign is active again.
        </Callout>
      )}

      <div id="qr-print" className="space-y-6">
        <section className="space-y-6 rounded-2xl border border-border bg-white p-8 text-center" aria-label="Poster">
          <p className="font-heading text-sm font-semibold tracking-wide text-muted-foreground uppercase">{BRAND.name}</p>
          <p className="font-display text-4xl text-foreground">{posterLine}</p>
          {/* SVG data URL made on the server: a plain img keeps the poster printable. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={qrAlt} width={360} height={360} className="mx-auto size-90" />
          <p className="font-mono text-lg font-semibold break-all text-foreground">{linkText}</p>
          <p className="border-t border-border pt-4 text-base font-medium text-foreground">{noFeeLine}</p>
        </section>

        <section className="break-before-page rounded-2xl border border-border bg-white p-4" aria-label="Sticker sheet">
          <ul className="grid grid-cols-3 gap-3">
            {Array.from({ length: STICKERS }, (_, i) => (
              <li key={i} className="space-y-1 rounded-lg border border-dashed border-border p-2 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qr} alt={i === 0 ? qrAlt : ""} width={120} height={120} className="mx-auto size-30" />
                <p className="text-xs font-semibold text-foreground">{posterLine}</p>
                <p className="font-mono text-[0.625rem] break-all text-foreground">{linkText}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-center text-xs text-foreground">{noFeeLine}</p>
        </section>
      </div>
    </div>
  );
}
