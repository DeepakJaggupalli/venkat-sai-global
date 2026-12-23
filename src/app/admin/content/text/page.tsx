import type { Metadata } from "next";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { PublicTextPreviewBar } from "@/components/admin/public-text/preview-bar";
import { PublicTextScopeTable } from "@/components/admin/public-text/scope-table";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { SETTINGS, type SettingKey } from "@/config/settings";
import { env } from "@/lib/env";
import { CONTENT_ADMIN_PATHS } from "@/modules/content/links";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { listScopeSummaries } from "@/modules/public-text/queries";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

import { SettingsGroupCard } from "../../settings/_components/settings-group-card";
import { loadSettingStates } from "../../settings/_lib/settings-admin";

export const metadata: Metadata = { title: "Website text" };

const SETTINGS_GROUP = "Website text";
const SETTING_KEYS = (Object.keys(SETTINGS) as SettingKey[]).filter((key) => SETTINGS[key].group === SETTINGS_GROUP);

/**
 * /admin/content/text: every public page whose designed text staff can replace (switch site.text_overrides), with
 * the number of texts changed and drafts waiting. View needs content.view; the preview length needs settings.manage.
 */
export default async function WebsiteTextPage() {
  const ctx = await requireStaff("content.view");
  await requireFeature("site.text_overrides");
  const [summaries, states, on] = await Promise.all([listScopeSummaries(), loadSettingStates(SETTING_KEYS), enabledFeatures()]);
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const translated = summaries.filter((s) => s.entry.kind === "namespace");
  const heroes = summaries.filter((s) => s.entry.kind === "hero");
  const bodies = summaries.filter((s) => s.entry.kind === "body");
  const bodiesOff = new Set(bodies.flatMap(({ entry }) => (entry.kind === "body" && !on.has(entry.feature) ? [entry.scope] : [])));

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <FeatureOffNotice feature="site.text_overrides_heroes" />
        <FeatureOffNotice feature="site.text_overrides_landing" />
        <FeatureOffNotice feature="site.text_overrides_help_pages" />
      </div>
      <PageHeader
        title="Website text"
        description="Replace the headings, intros and buttons of public pages in English, Hindi and Telugu. Pages show the original text until you publish a change, and Revert to original brings it back at any time. Every change is kept in the history."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Content", href: CONTENT_ADMIN_PATHS.content }, { label: "Website text" }]}
      />

      <Callout tone="info" title="Hindi and Telugu: typed by our staff">
        Text in Hindi and Telugu is typed by our staff, never machine-translated. Odia and Arabic pages keep the original text. The homepage hero and the CMS sections are edited in
        Content as before.
      </Callout>

      <PublicTextPreviewBar timeZone={timeZone} />

      <SectionCard title="Pages in English, Hindi and Telugu" description="Every text on these pages can be changed, in each language." flush contentClassName="px-4 pb-2 sm:px-6">
        <PublicTextScopeTable items={translated} caption="Pages in English, Hindi and Telugu" />
      </SectionCard>

      <SectionCard
        title="Page headings"
        description="The heading block at the top of English pages: the small label, the heading and the intro. A Hindi or Telugu version shows to visitors who chose that language."
        flush
        contentClassName="px-4 pb-2 sm:px-6"
      >
        <PublicTextScopeTable items={heroes} caption="Page headings" />
      </SectionCard>

      <SectionCard
        title="Page text"
        description="The whole text of English pages: headings, buttons, steps, cards and closing bands. A Hindi or Telugu version shows to visitors who chose that language."
        flush
        contentClassName="px-4 pb-2 sm:px-6"
      >
        <PublicTextScopeTable items={bodies} caption="Page text" switchedOff={bodiesOff} />
      </SectionCard>

      <SettingsGroupCard
        group={SETTINGS_GROUP}
        title="Preview"
        description="How long Preview drafts lasts for the staff member who starts it."
        keys={SETTING_KEYS}
        states={states}
        canEdit={staffCan(ctx, "settings.manage")}
        currencies={[]}
        countries={[]}
        timeZone={timeZone}
      />
    </div>
  );
}
