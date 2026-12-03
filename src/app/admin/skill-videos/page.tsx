import { Clapperboard } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { CopyLinkButton } from "@/components/admin/copy-link-button";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { VideoEmbed } from "@/components/shared/video-embed";
import type { SkillVideoStatus } from "@/db/schema/skill-videos";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { SKILL_VIDEO_STATUS_LABELS, SKILL_VIDEO_STATUS_TONE } from "@/modules/skill-videos/links";
import { countVideosByStatus, listVideosForReview } from "@/modules/skill-videos/service";

import { removeVideoAction, reviewVideoAction, videoShareLinkAction } from "./actions";

export const metadata: Metadata = { title: "Skill videos" };

const TABS: { key: SkillVideoStatus; label: string }[] = [
  { key: "pending", label: "To review" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Not approved" },
];

/**
 * Skill videos from workers (People Portal) and staff (CV page): review new links, then send a worker's approved videos
 * to an employer with a private page link.
 */
export default async function SkillVideosPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  const params = await searchParams;
  const counts = await countVideosByStatus();
  const tab = TABS.find((t) => t.key === sp(params, "tab")) ?? TABS[0]!;
  const items = await listVideosForReview(ctx, [tab.key]);

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="ops.skill_videos" />
      <PageHeader
        title="Skill videos"
        description="Short videos of workers at work, kept as YouTube (unlisted), Vimeo or Google Drive links. Workers add them in their account; you add them on the CV page. Approve a video before sending it, then copy the worker's private page link for the employer."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Skill videos" }]}
      />
      <nav aria-label="Video status" className="-mx-1 overflow-x-auto px-1">
        <ol className="flex min-w-max gap-2">
          {TABS.map((t) => (
            <li key={t.key}>
              <a
                href={`/admin/skill-videos?tab=${t.key}`}
                aria-current={tab.key === t.key ? "page" : undefined}
                className="flex min-w-32 flex-col rounded-xl border border-border bg-card px-4 py-3 shadow-xs transition-colors hover:border-teal/40 aria-[current=page]:border-teal aria-[current=page]:bg-teal-soft"
              >
                <span className="text-xs font-medium text-muted-foreground">{t.label}</span>
                <span className="font-heading text-xl font-semibold text-foreground">{counts[t.key]}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
      {items.length ? (
        <ul className="grid gap-4 lg:grid-cols-2" data-testid="video-list">
          {items.map((v) => (
            <li key={v.id} className="space-y-3 rounded-xl border border-border bg-card p-4" data-testid="video-row">
              <VideoEmbed url={v.url} title={v.title} />
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-navy">{v.title}</p>
                  <p className="text-sm text-muted-foreground">
                    {v.ownerName}
                    {v.trade ? ` · ${v.trade}` : ""}
                    {v.cvSubmissionId && v.ownerCode ? (
                      <>
                        {" · "}
                        <Link href={`/admin/cv-submissions/${v.cvSubmissionId}`} className="underline underline-offset-4">
                          {v.ownerCode}
                        </Link>
                      </>
                    ) : v.candidateId ? " · from their account" : ""}
                  </p>
                </div>
                <StatusBadge size="sm" tone={SKILL_VIDEO_STATUS_TONE[v.status]}>
                  {SKILL_VIDEO_STATUS_LABELS[v.status]}
                </StatusBadge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {v.status !== "approved" ? (
                  <ActionButton action={reviewVideoAction.bind(null, { id: v.id, decision: "approved", cvSubmissionId: v.cvSubmissionId })} variant="default" testId="approve-video">
                    Approve
                  </ActionButton>
                ) : (
                  <CopyLinkButton action={videoShareLinkAction.bind(null, v.cvSubmissionId ? { kind: "cv", id: v.cvSubmissionId } : { kind: "candidate", id: v.candidateId! })} label="Page for employers" />
                )}
                {v.status === "pending" ? (
                  <ActionButton action={reviewVideoAction.bind(null, { id: v.id, decision: "rejected", cvSubmissionId: v.cvSubmissionId })}>Not approve</ActionButton>
                ) : null}
                <ActionButton action={removeVideoAction.bind(null, { id: v.id, cvSubmissionId: v.cvSubmissionId })} confirm={{ title: "Remove this video link?", description: "The video itself stays where it is hosted.", destructive: true, confirmLabel: "Remove" }}>
                  Remove
                </ActionButton>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Clapperboard />} title="Nothing here" description="Videos workers add in their account, and those you add on CV pages, appear here." />
      )}
    </div>
  );
}
