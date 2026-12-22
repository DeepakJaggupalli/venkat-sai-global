import type { Metadata } from "next";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { CampaignsTable } from "@/components/admin/qr-campaigns/campaigns-table";
import { FilterBar, FilterChips, FilterPendingRegion, FilterScope, FilterSelect } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { parsePage, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import {
  QR_CAMPAIGN_KIND_OPTIONS,
  QR_CAMPAIGN_SETTING_KEYS,
  QR_CAMPAIGN_STATUS_OPTIONS,
  QR_CAMPAIGNS_EDIT,
  QR_CAMPAIGNS_FEATURE,
  QR_CAMPAIGNS_LINKS_FEATURE,
  QR_CAMPAIGNS_PATH,
  QR_CAMPAIGNS_RESULTS_FEATURE,
  QR_CAMPAIGNS_VIEW,
} from "@/modules/qr-campaigns/labels";
import { listCampaigns } from "@/modules/qr-campaigns/queries";
import { campaignListSearchSchema } from "@/modules/qr-campaigns/schemas";
import { requireFeature } from "@/modules/settings/feature-gate";

import { SettingsGroupCard } from "../settings/_components/settings-group-card";
import { loadSettingStates } from "../settings/_lib/settings-admin";

export const metadata: Metadata = { title: "QR campaigns" };

/**
 * /admin/campaigns — one campaign per place we advertise offline (village posters, newspaper ads, ITI visits...),
 * each with a QR code and a short link, and the visits, CVs, bookings and call-backs that came from it.
 */
export default async function QrCampaignsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff(QR_CAMPAIGNS_VIEW);
  await requireFeature(QR_CAMPAIGNS_FEATURE);
  const raw = await searchParams;
  const search = campaignListSearchSchema.parse({ status: raw.status, kind: raw.kind });
  const [result, settingStates] = await Promise.all([listCampaigns(staff, search, parsePage(raw, { defaultSize: 25 })), loadSettingStates(QR_CAMPAIGN_SETTING_KEYS)]);
  const canEdit = staffCan(staff, QR_CAMPAIGNS_EDIT);
  const filtered = Boolean(search.status || search.kind);

  return (
    <div className="space-y-6">
      <PageHeader
        title="QR campaigns"
        description="Make one campaign for each village poster, newspaper ad, ITI visit or pamphlet. Each gets a QR code and a short link. Visits are counted as numbers per day; a CV, booking or call-back sent after the link counts for the campaign. Costs stay in their own currency."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "QR campaigns" }]}
        actions={canEdit ? [{ label: "New campaign", href: `${QR_CAMPAIGNS_PATH}/new` }] : undefined}
      />
      <FeatureOffNotice feature={QR_CAMPAIGNS_LINKS_FEATURE} />
      <FeatureOffNotice feature={QR_CAMPAIGNS_RESULTS_FEATURE} />

      <FilterScope>
        <div className="space-y-4">
          <FilterBar label="Filter campaigns" paramKeys={["status", "kind"]}>
            <FilterSelect param="status" label="Status" allLabel="All statuses" options={QR_CAMPAIGN_STATUS_OPTIONS} />
            <FilterSelect param="kind" label="Where" allLabel="All places" options={QR_CAMPAIGN_KIND_OPTIONS} />
          </FilterBar>
          <FilterChips
            filters={[
              { param: "status", label: "Status", options: QR_CAMPAIGN_STATUS_OPTIONS },
              { param: "kind", label: "Where", options: QR_CAMPAIGN_KIND_OPTIONS },
            ]}
          />
          <FilterPendingRegion>
            <div className="space-y-4">
              <CampaignsTable items={result.items} filtered={filtered} canEdit={canEdit} />
              {result.total > result.pageSize ? (
                <Pagination pathname={QR_CAMPAIGNS_PATH} searchParams={raw} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="campaigns" />
              ) : null}
            </div>
          </FilterPendingRegion>
        </div>
      </FilterScope>

      <p className="text-xs text-muted-foreground">
        Counts are real counts: a visit is counted once per person per hour, link previews are not counted, and nobody is named. Cost per CV is the campaign&apos;s cost divided by its CVs, in
        the campaign&apos;s own currency; costs in different currencies are never added.
      </p>

      <SettingsGroupCard
        group="QR campaigns"
        title="QR campaign settings"
        description="How long a campaign is remembered after its link is opened, and the line printed under the QR code."
        keys={[...QR_CAMPAIGN_SETTING_KEYS]}
        states={settingStates}
        canEdit={staffCan(staff, "settings.manage")}
        currencies={[]}
        countries={[]}
      />
    </div>
  );
}
