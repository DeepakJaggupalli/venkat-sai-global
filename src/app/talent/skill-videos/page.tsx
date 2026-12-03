import type { Metadata } from "next";

import { ActionButton } from "@/components/admin/action-button";
import { ActionForm } from "@/components/admin/action-form";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { VideoEmbed } from "@/components/shared/video-embed";
import { getT } from "@/i18n/server";
import { requireFeature } from "@/modules/settings/feature-gate";
import { SKILL_VIDEO_STATUS_TONE } from "@/modules/skill-videos/links";
import { listVideosFor } from "@/modules/skill-videos/service";

import { requireOnboardedCandidate } from "../_lib/guard";
import { addMyVideoAction, removeMyVideoAction } from "./actions";

export const metadata: Metadata = { title: "Skill videos" };

/** The worker's skill videos: add a YouTube / Vimeo / Google Drive link; our team reviews it before sharing. */
export default async function MySkillVideosPage() {
  await requireFeature("ops.skill_videos");
  const { candidate } = await requireOnboardedCandidate();
  const [t, videos] = await Promise.all([getT("talent-training"), listVideosFor({ kind: "candidate", id: candidate.id })]);

  return (
    <div className="space-y-6">
      <PageHeader title={t("videos.title")} description={t("videos.description")} />
      <section className="max-w-2xl rounded-2xl border border-border bg-card p-4 sm:p-6">
        <ActionForm
          action={addMyVideoAction}
          submitLabel={t("videos.add")}
          resetOnSuccess
          testId="add-video-form"
          fields={[
            { name: "url", label: t("videos.url"), hint: t("videos.urlHint"), placeholder: "https://youtu.be/..." },
            { name: "title", label: t("videos.what"), placeholder: t("videos.whatPlaceholder") },
            { name: "trade", label: t("videos.trade"), optional: true },
          ]}
        />
      </section>
      {videos.length ? (
        <ul className="grid gap-4 lg:grid-cols-2" data-testid="my-videos">
          {videos.map((v) => (
            <li key={v.id} className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <VideoEmbed url={v.url} title={v.title} />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-foreground">{v.title}</p>
                <StatusBadge size="sm" tone={SKILL_VIDEO_STATUS_TONE[v.status]}>
                  {t(`videos.status.${v.status}`)}
                </StatusBadge>
              </div>
              <ActionButton action={removeMyVideoAction.bind(null, { id: v.id })} confirm={{ title: t("videos.remove"), destructive: true, confirmLabel: t("videos.remove") }}>
                {t("videos.remove")}
              </ActionButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("videos.empty")}</p>
      )}
    </div>
  );
}
