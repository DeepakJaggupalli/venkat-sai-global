import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { VideoEmbed } from "@/components/shared/video-embed";
import { requireFeature } from "@/modules/settings/feature-gate";
import { getSharedVideos } from "@/modules/skill-videos/service";

export const metadata: Metadata = { title: "Skill videos", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** /v/<signed token>: a worker's approved skill videos, sent by Venkat Sai to an employer (private link). */
export default async function SharedVideosPage({ params }: { params: Promise<{ token: string }> }) {
  await requireFeature("ops.skill_videos");
  const shared = await getSharedVideos((await params).token);
  if (!shared) notFound();
  return (
    <div className="container-page max-w-4xl space-y-8 py-10 sm:py-14">
      <header className="space-y-2">
        <p className="label-dot">Venkat Sai Global · skill videos</p>
        <h1 className="font-display text-3xl text-foreground sm:text-4xl">
          {shared.name}
          {shared.trade ? `, ${shared.trade}` : ""}
        </h1>
        <p className="text-muted-foreground">Videos of the candidate at work, checked by our team. Message us to arrange an interview or a trade test.</p>
      </header>
      {shared.videos.length ? (
        <ul className="grid gap-6 md:grid-cols-2" data-testid="shared-videos">
          {shared.videos.map((v) => (
            <li key={v.id} className="space-y-2">
              <VideoEmbed url={v.url} title={v.title} />
              <p className="font-medium text-foreground">{v.title}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-surface-subtle p-4 text-muted-foreground">No videos to show at the moment.</p>
      )}
      <WhatsAppButton message={`Hello Venkat Sai, I watched the skill videos of ${shared.name} and would like to talk.`} label="Message us on WhatsApp" className="min-h-12" />
    </div>
  );
}
