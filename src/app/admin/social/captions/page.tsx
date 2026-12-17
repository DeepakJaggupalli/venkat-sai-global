import type { Metadata } from "next";

import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { SETTINGS, type SettingKey } from "@/config/settings";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { CAPTION_PLACEHOLDERS } from "@/modules/social/caption-templates";
import { loadCaptionPreview, loadSavedCaptionTemplates } from "@/modules/social/captions";
import { requireFeature } from "@/modules/settings/feature-gate";

import { SettingsGroupCard } from "../../settings/_components/settings-group-card";
import { loadSettingStates } from "../../settings/_lib/settings-admin";
import { CaptionTemplatesForm } from "./_components/caption-templates-form";

export const metadata: Metadata = { title: "Social captions" };

const LINES_GROUP = "Social captions";
const LINE_KEYS = (Object.keys(SETTINGS) as SettingKey[]).filter((key) => SETTINGS[key].group === LINES_GROUP);

/**
 * /admin/social/captions: the lines in every post (no-fee promise, registration, hashtags, Telugu or Hindi line,
 * picture background) and the caption template per content type, with a preview from the newest published poster.
 * Viewing needs content.view; saving needs settings.manage (checked again in the actions).
 */
export default async function SocialCaptionsPage() {
  const ctx = await requireStaff("content.view");
  await requireFeature("social.posting");
  const canEdit = staffCan(ctx, "settings.manage");
  const [states, saved, preview] = await Promise.all([loadSettingStates(LINE_KEYS), loadSavedCaptionTemplates(), loadCaptionPreview()]);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title="Social captions"
        description="The text that goes with every post on Facebook, Instagram and Telegram. Salaries are shown exactly as written on the poster, with their currency. Every post says that candidates never pay a placement fee."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Post everywhere", href: "/admin/social" }, { label: "Captions" }]}
      />

      <SettingsGroupCard
        group={LINES_GROUP}
        title="Lines in every post"
        description="The no-fee line is always added (blank = the standard text). The registration line, hashtags and the Telugu or Hindi line are added only when you fill them in."
        keys={LINE_KEYS}
        states={states}
        canEdit={canEdit}
        currencies={[]}
        countries={[]}
      />

      <SectionCard title="Placeholders" description="Use these in the templates below. A line whose placeholders are all empty is left out of the post.">
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          {CAPTION_PLACEHOLDERS.map((p) => (
            <div key={p.key} className="contents">
              <dt className="font-mono text-foreground">{`{${p.key}}`}</dt>
              <dd className="text-muted-foreground">{p.description}</dd>
            </div>
          ))}
        </dl>
      </SectionCard>

      <SectionCard
        title="Caption templates"
        description="One template per kind of post. Telegram captions are cut to 1024 characters, Instagram to 2200 and Facebook to 5000: trades go first, then the summary; the link and the no-fee line are never cut."
      >
        {preview.state === "none" ? (
          <p className="mb-4 text-sm text-muted-foreground">No poster yet. Previews appear once a requirement poster is published.</p>
        ) : preview.state === "unavailable" ? (
          <Callout tone="neutral" className="mb-4">
            The preview is not available right now. The templates can still be edited and saved.
          </Callout>
        ) : (
          <p className="mb-4 text-sm text-muted-foreground">Previews use the newest published poster: {preview.posterTitle}.</p>
        )}
        <CaptionTemplatesForm saved={saved} preview={preview.state === "ok" ? preview.values : null} canEdit={canEdit} />
      </SectionCard>
    </div>
  );
}
