import { ExternalLink, Printer } from "lucide-react";
import type { Metadata } from "next";

import { ActionForm } from "@/components/admin/action-form";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { AreaSwitchedOff } from "@/components/switched-off/area-switched-off";
import { CopyButton } from "@/components/shared/copy-button";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { featureOff, featureOn } from "@/modules/settings/feature-gate";
import { getGoogleReviewUrl } from "@/modules/worker-reviews/google";
import { googleReviewMessage } from "@/modules/worker-reviews/google-link";
import { WORKER_REVIEWS_ADMIN_PATH } from "@/modules/worker-reviews/service";

import { saveGoogleReviewUrlAction } from "./actions";

export const metadata: Metadata = { title: "Google reviews" };

/**
 * /admin/reviews/google: the Google review link, Google's rules in plain words, the WhatsApp message and a printable
 * QR poster. The website asks everyone the same way (after every worker review, on the certificates page).
 */
export default async function GoogleReviewsPage() {
  const ctx = await requireStaff("candidates.manage");
  if (await featureOff("admin.google_reviews")) return <AreaSwitchedOff feature="admin.google_reviews" />;
  const canManage = staffCan(ctx, "settings.manage");
  const [link, promptsOn] = await Promise.all([getGoogleReviewUrl(), featureOn("site.google_review_prompts")]);
  const message = link ? googleReviewMessage(link) : "";

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <FeatureOffNotice feature="site.google_review_prompts" />
      <PageHeader
        title="Google reviews"
        description="Reviews on Google help workers trust you and help your business show up when people search for overseas job agencies."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Worker reviews", href: WORKER_REVIEWS_ADMIN_PATH }, { label: "Google reviews" }]}
      />

      <SectionCard title="Your Google review link" description="Search for your business name on Google while signed in to the business Google account, open your Business Profile, press Ask for reviews (or Get more reviews) and copy the link.">
        <p className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Status:</span>
          {link ? <StatusBadge tone={promptsOn ? "success" : "warning"}>{promptsOn ? "Showing on the website" : "Link saved, prompts switched off"}</StatusBadge> : <StatusBadge tone="warning">No link yet</StatusBadge>}
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-navy underline underline-offset-4">
              Open the link
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          ) : null}
        </p>
        {canManage ? (
          <ActionForm action={saveGoogleReviewUrlAction} submitLabel="Save link" testId="google-review-form" fields={[{ name: "url", label: "Google review link", optional: true, defaultValue: link, placeholder: "https://g.page/r/.../review" }]} />
        ) : (
          <p className="text-sm text-muted-foreground">Ask a Super Admin to add the link.</p>
        )}
      </SectionCard>

      <SectionCard title="Google's rules" description="Breaking them can get reviews removed or the Business Profile suspended.">
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          <li>Ask everyone the same way, not only people you think are happy.</li>
          <li>Never offer money, discounts, gifts or faster service for a review.</li>
          <li>Never write reviews yourself, ask staff or relatives to write them, or buy them.</li>
          <li>Reply politely to every review, good or bad, from your Business Profile.</li>
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">The website follows these rules: the review button shows to every worker after they send a review here, whatever they wrote, and on everyone&apos;s certificates page.</p>
      </SectionCard>

      {link ? (
        <>
          <SectionCard title="Ask on WhatsApp" description="Copy this message and send it to workers after they travel, and to trainees when they finish a course.">
            <p className="rounded-xl border border-border bg-surface-subtle p-4 text-sm whitespace-pre-line" data-testid="google-review-message">
              {message}
            </p>
            <div className="mt-3">
              <CopyButton value={message} label="message" showLabel variant="outline" size="sm" />
            </div>
          </SectionCard>

          <SectionCard title="Poster for the office" description="Print it (A4) and put it at the reception and the workshop. People scan the QR code with their phone camera.">
            <Button asChild variant="outline">
              <a href="/admin/reviews/google/poster" target="_blank" rel="noopener noreferrer" data-testid="google-review-poster">
                <Printer aria-hidden="true" />
                Open the poster (PDF)
              </a>
            </Button>
          </SectionCard>
        </>
      ) : null}
    </div>
  );
}
