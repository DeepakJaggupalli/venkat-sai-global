import { Printer } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { CampaignForm } from "@/components/admin/qr-campaigns/campaign-form";
import { CampaignResultsTable, type ResultLinks } from "@/components/admin/qr-campaigns/campaign-results-table";
import { CampaignStatusButtons } from "@/components/admin/qr-campaigns/campaign-status-buttons";
import { QrDownloadLinks } from "@/components/admin/qr-campaigns/qr-download-links";
import { ShortLink } from "@/components/admin/qr-campaigns/short-link";
import { BarChart } from "@/components/shared/charts";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { MoneyText } from "@/components/shared/money-text";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { env } from "@/lib/env";
import { BOOKINGS_ADMIN_PATH, BOOKINGS_PERMISSION } from "@/modules/bookings/schemas";
import { CALLBACK_ADMIN_PATH, CALLBACK_PERMISSION } from "@/modules/callbacks/rules";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import {
  campaignAdminPath,
  campaignShortPath,
  QR_CAMPAIGN_KIND_LABELS,
  QR_CAMPAIGN_STATUS_HINTS,
  QR_CAMPAIGN_STATUS_LABELS,
  QR_CAMPAIGN_STATUS_TONES,
  QR_CAMPAIGNS_EDIT,
  QR_CAMPAIGNS_FEATURE,
  QR_CAMPAIGNS_LINKS_FEATURE,
  QR_CAMPAIGNS_PATH,
  QR_CAMPAIGNS_POSTER_FEATURE,
  QR_CAMPAIGNS_VIEW,
} from "@/modules/qr-campaigns/labels";
import { campaignLinkUrl, campaignQrDataUrl } from "@/modules/qr-campaigns/qr";
import { CAMPAIGN_CHART_DAYS, CAMPAIGN_RESULTS_SHOWN, getCampaignDetail } from "@/modules/qr-campaigns/queries";
import { isCampaignId } from "@/modules/qr-campaigns/schemas";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { currencyOptions } from "@/modules/taxonomy/queries";

export const metadata: Metadata = { title: "QR campaign" };

/**
 * /admin/campaigns/<id> — one campaign: its QR code and short link, visits per day, the CVs, bookings and call-backs
 * that came from it (linked only for staff who may open them), pause / end and the edit form (content.edit).
 */
export default async function QrCampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff(QR_CAMPAIGNS_VIEW);
  await requireFeature(QR_CAMPAIGNS_FEATURE);
  const { id } = await params;
  if (!isCampaignId(id)) notFound();
  const detail = await getCampaignDetail(staff, id);
  if (!detail) notFound();
  const { campaign, totals } = detail;
  const canEdit = staffCan(staff, QR_CAMPAIGNS_EDIT);
  const [on, qr, currencies] = await Promise.all([enabledFeatures(), campaignQrDataUrl(campaign.code), canEdit ? currencyOptions() : Promise.resolve([])]);
  const linkUrl = campaignLinkUrl(campaign.code);
  const timeZone = staff.user.timezone ?? env().DEFAULT_TIMEZONE;
  const links: ResultLinks = {
    cv: staffCan(staff, "candidates.view") ? "/admin/cv-submissions" : null,
    booking: staffCan(staff, BOOKINGS_PERMISSION) ? BOOKINGS_ADMIN_PATH : null,
    call_back: staffCan(staff, CALLBACK_PERMISSION) && on.has("site.callbacks") ? CALLBACK_ADMIN_PATH : null,
  };
  const posterOn = on.has(QR_CAMPAIGNS_POSTER_FEATURE);
  const hasVisits = detail.daily.some((d) => d.qr + d.link > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={campaign.name}
        eyebrow={QR_CAMPAIGN_KIND_LABELS[campaign.kind]}
        status={
          <StatusBadge tone={QR_CAMPAIGN_STATUS_TONES[campaign.status]} dot>
            {QR_CAMPAIGN_STATUS_LABELS[campaign.status]}
          </StatusBadge>
        }
        description={QR_CAMPAIGN_STATUS_HINTS[campaign.status]}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "QR campaigns", href: QR_CAMPAIGNS_PATH }, { label: campaign.name }]}
        actions={[
          ...(posterOn ? [{ label: "Print QR poster", href: `${campaignAdminPath(campaign.id)}/poster`, icon: <Printer aria-hidden="true" />, variant: "outline" as const }] : []),
          ...(canEdit ? [<CampaignStatusButtons key="status" id={campaign.id} status={campaign.status} />] : []),
        ]}
      />
      <FeatureOffNotice feature={QR_CAMPAIGNS_LINKS_FEATURE} />

      <StatGrid columns={4}>
        <StatCard label="Visits from the QR code" value={totals.qrVisits} />
        <StatCard label="Visits from the typed link" value={totals.linkVisits} />
        <StatCard label="CVs" value={totals.cvs} />
        <StatCard label="Bookings and call-backs" value={totals.bookings + totals.callBacks} hint={`${totals.bookings} bookings, ${totals.callBacks} call-backs`} />
      </StatGrid>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <SectionCard title="QR code and short link" description="Print the QR code or download it for a print shop. Scans count as QR visits; the typed or shared link counts as link visits.">
          <div className="space-y-4">
            {/* SVG data URL made on the server: a plain img keeps it printable and downloadable. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr} alt={`QR code for ${linkUrl}`} width={240} height={240} className="mx-auto size-60 rounded-md border border-border bg-white" />
            <ShortLink code={campaign.code} url={linkUrl} showLabel />
            <p className="text-xs break-all text-muted-foreground">{linkUrl}</p>
            <QrDownloadLinks id={campaign.id} code={campaign.code} />
          </div>
        </SectionCard>

        <SectionCard title={`Visits per day, last ${CAMPAIGN_CHART_DAYS} days`} description="India days. One visit per person per hour; link previews are not counted.">
          <BarChart
            title={`Visits per day, last ${CAMPAIGN_CHART_DAYS} days`}
            index="day"
            indexLabel="Day"
            xFormat="date"
            stacked
            data={hasVisits ? detail.daily : []}
            series={[
              { key: "qr", label: "QR code" },
              { key: "link", label: "Typed or shared link" },
            ]}
            emptyText="No visits in these days."
          />
        </SectionCard>
      </div>

      <SectionCard
        title="Results"
        description={`CVs, bookings and call-backs sent after someone opened this campaign's link (latest ${CAMPAIGN_RESULTS_SHOWN}). References open the record only if you may see it.`}
        flush
      >
        <CampaignResultsTable results={detail.results} links={links} timeZone={timeZone} />
      </SectionCard>

      <SectionCard title="Details">
        <KeyValueList
          columns={2}
          items={[
            { label: "Where", value: QR_CAMPAIGN_KIND_LABELS[campaign.kind] },
            { label: "Place", value: campaign.place },
            { label: "Short link", value: campaignShortPath(campaign.code) },
            { label: "Page the link opens", value: campaign.landingPath },
            { label: "Starts on", value: campaign.startsOn ? <DateText value={campaign.startsOn} dateOnly /> : null },
            { label: "Ends on", value: campaign.endsOn ? <DateText value={campaign.endsOn} dateOnly /> : null },
            { label: "Cost", value: campaign.costMinor === null ? null : <MoneyText amountMinor={campaign.costMinor} currency={campaign.costCurrency} /> },
            {
              label: "Cost per CV",
              value: detail.costPerCvMinor === null ? null : <MoneyText amountMinor={detail.costPerCvMinor} currency={campaign.costCurrency} />,
              hint: "The cost divided by the CVs, in the campaign's own currency.",
            },
            { label: "Created", value: <DateText value={campaign.createdAt} mode="datetime" timeZone={timeZone} /> },
            { label: "Notes", value: campaign.notes, fullWidth: true },
          ]}
        />
      </SectionCard>

      {canEdit ? (
        <SectionCard
          title="Edit campaign"
          description={detail.codeLocked ? "The short link code is fixed because the link has already been opened: printed QR codes keep working." : "You can still change the short link code: nobody has opened it yet."}
        >
          <CampaignForm campaign={campaign} currencies={currencies} codeLocked={detail.codeLocked} />
        </SectionCard>
      ) : null}
    </div>
  );
}
