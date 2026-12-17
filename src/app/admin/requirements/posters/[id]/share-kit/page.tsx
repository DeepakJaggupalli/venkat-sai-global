import { Download, ImageIcon, Share2 } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatCard, StatGrid } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { shareKitPosterIdSchema } from "@/modules/share-kit/schemas";
import { buildShareKit, shareKitPagePath } from "@/modules/share-kit/service";
import { SHARE_IMAGE_LABELS, SHARE_IMAGE_SIZES, SHARE_KIT_SITES_PATH, type ShareImageSize } from "@/modules/share-kit/sites";
import { SOCIAL_IMAGE_PIXELS } from "@/modules/social/images";

import { ShareKitSiteCardView } from "./_components/site-card";
import { jobCardsHeaderActions } from "@/components/admin/job-cards/share-kit-actions";

export const metadata: Metadata = { title: "Share kit" };

const pixels = (size: ShareImageSize): string => `${SOCIAL_IMAGE_PIXELS[size].width} x ${SOCIAL_IMAGE_PIXELS[size].height}`;

/**
 * Share kit of a published requirement poster (content.view): the poster in three sizes to download and, per job
 * site without a posting API, the ready text, the site's own link, Open site and the visits and CVs from that site.
 */
export default async function PosterShareKitPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff("content.view");
  await requireFeature("site.requirements", "social.share_kit");
  const id = shareKitPosterIdSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const kit = await buildShareKit(ctx, id.data);
  if (!kit) notFound();
  const { poster, sites, totals } = kit;
  const canSeeSites = staffCan(ctx, "settings.view");
  const imageBase = `${shareKitPagePath(poster.id)}/image`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Share kit: ${poster.title}`}
        description="Post this requirement on job sites and apps that have no automatic posting: download the picture in the size the site wants, copy its ready text, then open the site and paste. Every site gets its own link, so you can see where visits and CVs come from."
        breadcrumbs={[{ label: "Requirement posters", href: "/admin/requirements/posters" }, { label: poster.title }, { label: "Share kit" }]}
        backLink={{ href: "/admin/requirements/posters", label: "Back to posters" }}
        actions={[
          { label: "View on website", href: poster.publicPath, variant: "outline", external: true },
          ...(canSeeSites ? [{ label: "Sites and texts", href: SHARE_KIT_SITES_PATH, variant: "outline" as const }] : []),
          ...(await jobCardsHeaderActions(poster.id)),
        ]}
      />

      <SectionCard title="Poster pictures" description="The whole poster is kept: it is padded to the size, never cropped. Downloads are made when you tap and are not stored.">
        {poster.imageFileId ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            {poster.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- poster served by the files module
              <img src={poster.imageUrl} alt={`Poster: ${poster.title}`} className="max-h-72 w-full max-w-56 rounded-md border border-border object-contain" />
            ) : null}
            <ul className="flex flex-wrap gap-2" aria-label="Download the poster">
              {SHARE_IMAGE_SIZES.map((size) => (
                <li key={size}>
                  <Button asChild variant="outline">
                    <a href={`${imageBase}?size=${size}`} download data-testid={`share-download-${size}`}>
                      <Download aria-hidden="true" />
                      {SHARE_IMAGE_LABELS[size]} {pixels(size)}
                    </a>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <EmptyState
            icon={<ImageIcon />}
            size="sm"
            title="This poster has no picture"
            description="Add the poster picture on the edit page to download it in the job site sizes. The texts below work without it."
            primaryAction={{ label: "Edit poster", href: `/admin/content/requirement_posts/${poster.id}` }}
          />
        )}
      </SectionCard>

      {totals ? (
        <StatGrid columns={3}>
          <StatCard label="Visits from shared links" value={totals.visits} hint="Counted once per visitor and site per hour. Numbers only." />
          <StatCard label="CVs from shared links" value={totals.cvs} hint="CVs sent for this requirement after opening a site's link." />
          <StatCard label="Sites on" value={sites.length} />
        </StatGrid>
      ) : (
        <Callout tone="info" title="Tracking links are off">
          The texts use the plain requirement page address, so visits and CVs per site are not counted. Turn on the switch for share kit tracking links on Settings, Modules to count them.
        </Callout>
      )}

      {sites.length ? (
        <section aria-labelledby="share-sites-heading" className="space-y-3">
          <h2 id="share-sites-heading" className="font-heading text-lg font-semibold text-foreground">
            Ready text per site
          </h2>
          <ul className="grid gap-4 lg:grid-cols-2">
            {sites.map((site) => (
              <ShareKitSiteCardView key={site.key} site={site} imageHint={pixels(site.image)} />
            ))}
          </ul>
        </section>
      ) : (
        <EmptyState
          icon={<Share2 />}
          title="No sites are on"
          description="Switch on the job sites and apps you post to, and check their texts and posting pages."
          primaryAction={canSeeSites ? { label: "Sites and texts", href: SHARE_KIT_SITES_PATH } : undefined}
        />
      )}
    </div>
  );
}
