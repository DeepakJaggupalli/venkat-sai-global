import type { Metadata } from "next";
import Link from "next/link";

import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import type { FeatureKey } from "@/config/features";
import { CONTENT_ADMIN_PATHS } from "@/modules/content/links";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { HOME_BLOCKS, homeLayoutRows } from "@/modules/site-look/layout";
import { getSiteLookAdmin } from "@/modules/site-look/queries";

import { HomeLayoutForm, type HomeLayoutRow } from "./_components/home-layout-form";
import { LogoForm } from "./_components/logo-form";
import { PresetForm } from "./_components/preset-form";

export const metadata: Metadata = { title: "Website look" };

const MODULES_HREF = "/admin/settings/modules";

/** A part whose own switch is off: the website uses the standard look for it, and the card is not shown. */
function SwitchedOff({ title, feature, standard }: { title: string; feature: FeatureKey; standard: string }) {
  return (
    <SectionCard title={title}>
      <p className="text-sm text-muted-foreground">
        Switched off in Modules, so the website uses {standard}.{" "}
        <Link href={`${MODULES_HREF}?q=${encodeURIComponent(feature)}`} className="font-semibold text-foreground underline underline-offset-4">
          Switch it on in Modules
        </Link>
      </p>
    </SectionCard>
  );
}

/**
 * /admin/content/look (content.view; changes need content.publish, a logo upload also media.manage): the colour
 * preset, the uploaded logo and the order of the homepage sections. Each part has its own switch (Settings,
 * Modules); switched off, the website shows the standard colours, logo and order, and the saved choice is kept.
 */
export default async function WebsiteLookPage() {
  const ctx = await requireStaff("content.view");
  await requireFeature("site.look_controls");
  const canChange = staffCan(ctx, "content.publish");
  const canUpload = canChange && staffCan(ctx, "media.manage");
  const [on, look] = await Promise.all([enabledFeatures(), getSiteLookAdmin()]);

  const info = new Map<string, (typeof HOME_BLOCKS)[number]>(HOME_BLOCKS.map((b) => [b.key, b]));
  const rows: HomeLayoutRow[] = homeLayoutRows(look.homeLayout).map(({ key, shown }) => {
    const block = info.get(key)!;
    const cms: readonly string[] = block.cms;
    const features: readonly FeatureKey[] = block.features;
    return {
      key,
      label: block.label,
      shown,
      cmsHidden: cms.length > 0 && !cms.some((k) => look.cmsShown.includes(k)),
      switchedOff: features.length > 0 && !features.some((f) => on.has(f)) ? features[0]! : null,
      needsContent: block.needsContent,
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Website look"
        description="The colours, the logo and the order of the homepage sections on the public website. The portals and the Command Centre keep their own look."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Content", href: CONTENT_ADMIN_PATHS.content }, { label: "Website look" }]}
      />
      {canChange ? null : <Callout tone="info">You can see the website look here. Changing it needs the permission to publish content.</Callout>}

      {on.has("site.theme_presets") ? (
        <SectionCard title="Colours" description="One accent colour for links, icons, tints and labels. Every set is checked for readable contrast (WCAG 2.2 AA); the figures are calculated from the colours.">
          <PresetForm current={look.preset} canChange={canChange} />
        </SectionCard>
      ) : (
        <SwitchedOff title="Colours" feature="site.theme_presets" standard="the standard colours" />
      )}

      {on.has("site.custom_logo") ? (
        <SectionCard title="Logo" description="Shown in the website header, the phone menu and the footer. Without an upload the standard logo is shown.">
          <LogoForm logo={look.logo} canChange={canChange} canUpload={canUpload} />
        </SectionCard>
      ) : (
        <SwitchedOff title="Logo" feature="site.custom_logo" standard="the standard logo" />
      )}

      {on.has("site.home_layout") ? (
        <SectionCard
          title="Homepage order"
          description="The sections between the destination rails and the closing call to action. The hero, the latest requirements, the banners and the contact band stay where they are. A saved order replaces the order of the sections in Content > Homepage; headings and texts still come from there."
        >
          <HomeLayoutForm initial={rows} homepageHref={CONTENT_ADMIN_PATHS.collection("homepage")} canChange={canChange} />
        </SectionCard>
      ) : (
        <SwitchedOff title="Homepage order" feature="site.home_layout" standard="the standard homepage order" />
      )}
    </div>
  );
}
