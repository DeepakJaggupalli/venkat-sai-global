import type { Metadata } from "next";

import { SettingsGroupCard } from "@/app/admin/settings/_components/settings-group-card";
import { loadSettingStates } from "@/app/admin/settings/_lib/settings-admin";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { listShareSites } from "@/modules/share-kit/service";

import { ShareSitesForm } from "./_components/sites-form";

export const metadata: Metadata = { title: "Share kit sites" };

/**
 * Share kit sites (settings.view; changes need settings.manage): the job sites and apps in every poster's share kit,
 * their posting pages, texts, picture sizes and order, and how long a site's link counts for CVs.
 */
export default async function ShareKitSitesPage() {
  const ctx = await requireStaff("settings.view");
  await requireFeature("social.share_kit");
  const canManage = staffCan(ctx, "settings.manage");
  const [sites, states, linksOn] = await Promise.all([listShareSites(), loadSettingStates(["share_kit.link_days"]), featureOn("social.share_kit_links")]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Share kit sites"
        description="Job sites and apps without automatic posting. Each published requirement poster has a share kit with the poster in the right size and the ready text for every site that is on here. Open it from Requirement posters, Share kit."
        actions={[{ label: "Requirement posters", href: "/admin/requirements/posters", variant: "outline" }]}
      />

      <SectionCard
        title="Sites and texts"
        description="The posting pages are the sites' main addresses: check each one and change it to the page you post from. Texts never hold candidate details, and the no-fee line is always included."
      >
        <ShareSitesForm initial={sites} canManage={canManage} />
      </SectionCard>

      <SettingsGroupCard
        group="Share kit"
        title="Tracking links"
        description={
          linksOn
            ? "Each site's link (/go/...) adds one to that site's visits and remembers the site on the visitor's phone (a cookie with the site name only), so a CV sent within these days counts for that site."
            : "Tracking links are switched off, so the share kit uses plain links and nothing is counted. This number is used once they are on again."
        }
        keys={["share_kit.link_days"]}
        states={states}
        canEdit={canManage}
        currencies={[]}
        countries={[]}
      />
    </div>
  );
}
