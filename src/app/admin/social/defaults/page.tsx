import type { Metadata } from "next";
import Link from "next/link";

import { SocialDefaultsForm, type SocialDefaultsRow } from "@/components/admin/social/defaults-form";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import {
  getSocialDefaultChannels,
  SOCIAL_CONTENT_TYPE_LABELS,
  SOCIAL_CONTENT_TYPE_SWITCH,
  SOCIAL_CONTENT_TYPES,
  SOCIAL_DEFAULT_CHANNELS,
  SOCIAL_TICK_CHANNEL_LABELS,
  socialDefaultChannelsFor,
} from "@/modules/social/choices";

export const metadata: Metadata = { title: "Post everywhere defaults" };

/**
 * /admin/social/defaults: the channels ticked by default for each content type on publishing screens (and used when
 * nobody chose, or while the ticks are switched off). Viewing needs settings.view; saving needs settings.manage
 * (checked again in the action).
 */
export default async function SocialDefaultsPage() {
  const ctx = await requireStaff("settings.view");
  await requireFeature("social.posting");
  const canEdit = staffCan(ctx, "settings.manage");
  const [defaults, on] = await Promise.all([getSocialDefaultChannels(), enabledFeatures()]);

  const rows: SocialDefaultsRow[] = SOCIAL_CONTENT_TYPES.map((type) => ({
    type,
    label: SOCIAL_CONTENT_TYPE_LABELS[type],
    switchOn: on.has(SOCIAL_CONTENT_TYPE_SWITCH[type]),
    switchKey: SOCIAL_CONTENT_TYPE_SWITCH[type],
    channels: socialDefaultChannelsFor(type),
    checked: defaults[type],
  }));
  // Google Business Profile and LinkedIn are optional: ticked per item only, never by default.
  const columns = SOCIAL_DEFAULT_CHANNELS.map((channel) => ({ channel, label: SOCIAL_TICK_CHANNEL_LABELS[channel] }));
  const optionalNote = on.has("social.google_business") || on.has("social.linkedin") ? " Google Business Profile and LinkedIn are never ticked by default: staff tick them for one item at a time." : "";

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title="Post everywhere defaults"
        description="Which channels are ticked under Also post to when staff publish each kind of item. Staff can change the ticks for one item before it goes live; posting happens on publishing or on approval."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Post everywhere", href: "/admin/social" }, { label: "Defaults" }]}
      />
      {!on.has("social.publish_ticks") ? (
        <Callout tone="info" title="The Also post to ticks are switched off">
          Every item posts to the defaults of its type.{" "}
          <Link href="/admin/settings/modules#flag-social.publish_ticks" className="font-medium underline underline-offset-4">
            Turn the ticks on in Modules
          </Link>
          .
        </Callout>
      ) : null}
      <SectionCard
        title="Default channels"
        headingLevel="h2"
        description={`Google is told about requirement posters only (job pages). Worker stories are posted with the trade, country and link only, never the name, words or photo; they start with no channels. A switch that is off stops that type being posted at all.${optionalNote}`}
      >
        <SocialDefaultsForm rows={rows} columns={columns} canEdit={canEdit} />
      </SectionCard>
    </div>
  );
}
