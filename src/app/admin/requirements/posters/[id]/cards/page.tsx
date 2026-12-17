import { Download, QrCode } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ShareCardButton } from "@/components/admin/job-cards/share-card-button";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { hasNonLatinText, JOB_CARD_SIZE_LABELS, JOB_CARD_SIZES, jobCardFileName, jobCardImagePath, jobCardsPagePath, type JobCardSize } from "@/modules/job-cards/layout";
import { jobCardPosterIdSchema, jobCardQrSchema } from "@/modules/job-cards/schemas";
import { getJobCardData, listJobCardQrChoices } from "@/modules/job-cards/service";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { shareKitPagePath } from "@/modules/share-kit/service";
import { SOCIAL_IMAGE_PIXELS } from "@/modules/social/images";

export const metadata: Metadata = { title: "Job cards" };

const SELECT =
  "h-10 w-full rounded-lg border border-input bg-white px-3 text-sm text-foreground shadow-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-72";

const PREVIEW: Record<JobCardSize, string> = {
  square: "aspect-square w-full max-w-sm",
  story: "aspect-[9/16] w-full max-w-60",
};

const pixels = (size: JobCardSize): string => `${SOCIAL_IMAGE_PIXELS[size].width} x ${SOCIAL_IMAGE_PIXELS[size].height}`;

/**
 * Job cards of a published requirement poster (content.view): a designed picture made from the poster's data in
 * square and story sizes, with a QR code, to download or share. Nothing is stored.
 */
export default async function PosterJobCardsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("content.view");
  await requireFeature("site.requirements", "social.job_cards");
  const id = jobCardPosterIdSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const sp = await searchParams;
  const requestedQr = jobCardQrSchema.parse(typeof sp.qr === "string" ? sp.qr : undefined);
  const [card, qrChoices, storyOn, shareKitOn] = await Promise.all([getJobCardData(ctx, id.data, { qr: requestedQr }), listJobCardQrChoices(), featureOn("social.job_cards_story"), featureOn("social.share_kit")]);
  if (!card) notFound();

  const qrKey = card.qr?.key ?? "";
  const sizes = JOB_CARD_SIZES.filter((size) => size === "square" || storyOn);
  const nonLatin = hasNonLatinText([card.title, card.eyebrow, ...card.trades.flatMap((t) => [t.trade, t.pay])]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Job cards: ${card.title}`}
        description="A clear picture of this requirement for WhatsApp, Facebook, Instagram and job groups, made from the poster's details. Pay is shown exactly as written on the poster and the no placement fee line is always on the card. Pictures are made when you open them and are not stored."
        breadcrumbs={[{ label: "Requirement posters", href: "/admin/requirements/posters" }, { label: card.title }, { label: "Job cards" }]}
        backLink={{ href: "/admin/requirements/posters", label: "Back to posters" }}
        actions={[
          ...(shareKitOn ? [{ label: "Share kit", href: shareKitPagePath(card.posterId), variant: "outline" as const }] : []),
          { label: "Edit poster", href: `/admin/content/requirement_posts/${card.posterId}`, variant: "outline" as const },
        ]}
      />

      {nonLatin ? (
        <Callout tone="warning" title="Some text is not in English letters">
          The card can only draw English letters, so other scripts may show as empty boxes. Type the poster in English for the card, or use the poster photo in the share kit.
        </Callout>
      ) : null}
      {card.applyByPassed ? (
        <Callout tone="info" title="The apply-by date has passed">
          It is left off the card. If the requirement is still open, change the date on the edit page and publish it.
        </Callout>
      ) : null}

      {qrChoices.length ? (
        <SectionCard title="QR code" description="Choose where the QR code on the card opens. A job site's own link counts its visits and CVs in the share kit.">
          <form method="get" action={jobCardsPagePath(card.posterId)} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="job-card-qr">QR opens</Label>
              <select id="job-card-qr" name="qr" defaultValue={qrKey} className={SELECT}>
                {qrChoices.map((choice) => (
                  <option key={choice.key || "page"} value={choice.key}>
                    {choice.key ? `${choice.label} link` : choice.label}
                  </option>
                ))}
              </select>
            </div>
            <Button type="submit" variant="outline">
              <QrCode aria-hidden="true" />
              Show cards
            </Button>
          </form>
          {card.qr ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Now opens: <span className="font-medium break-all text-foreground">{card.qr.url}</span>
            </p>
          ) : null}
        </SectionCard>
      ) : null}

      <ul className="grid gap-6 md:grid-cols-2" aria-label="Job cards">
        {sizes.map((size) => {
          const src = jobCardImagePath(card.posterId, size, { qr: qrKey });
          const fileName = jobCardFileName(card.slug, size);
          return (
            <li key={size}>
              <SectionCard title={`${JOB_CARD_SIZE_LABELS[size]} ${pixels(size)}`} description={size === "square" ? "For Facebook, Instagram posts and WhatsApp groups." : "For WhatsApp status and Instagram stories."}>
                <div className="space-y-4">
                  {/* eslint-disable-next-line @next/next/no-img-element -- made on request by the job card route, never stored */}
                  <img src={src} alt={`Job card, ${size}: ${card.title}`} width={SOCIAL_IMAGE_PIXELS[size].width} height={SOCIAL_IMAGE_PIXELS[size].height} loading="lazy" className={`${PREVIEW[size]} h-auto rounded-md border border-border bg-white`} />
                  <div className="flex flex-wrap gap-2">
                    <Button asChild>
                      <a href={jobCardImagePath(card.posterId, size, { qr: qrKey, download: true })} download={fileName} data-testid={`job-card-download-${size}`}>
                        <Download aria-hidden="true" />
                        Download {size}
                      </a>
                    </Button>
                    <ShareCardButton key={src} imageUrl={src} fileName={fileName} title={card.title} sizeLabel={JOB_CARD_SIZE_LABELS[size]} />
                  </div>
                </div>
              </SectionCard>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
