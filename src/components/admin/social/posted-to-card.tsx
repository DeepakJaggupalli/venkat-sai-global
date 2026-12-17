import { ExternalLink } from "lucide-react";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import type { StatusPreset } from "@/components/shared/status-presets";
import { StatusBadge } from "@/components/shared/status-badge";
import type { CmsCollection } from "@/db/schema";
import type { SocialChannel } from "@/db/schema/social-posts";
import { featureOn } from "@/modules/settings/feature-gate";
import { loadSocialChoice, resolveSocialChannels, SOCIAL_CONTENT_TYPE_LABELS, SOCIAL_TICK_CHANNEL_LABELS, socialTickOptions, socialTicksShown } from "@/modules/social/choices";
import { findSocialItem, loadSocialItemPosts, postedToLogHref } from "@/modules/social/item-status";
import { socialTypeForCollection } from "@/modules/social/sources";
import type { SocialContentType, SocialSource } from "@/modules/social/types";

import { SocialChoicesForm } from "./choices-form";

const CHANNEL_LABELS: Record<SocialChannel, string> = { ...SOCIAL_TICK_CHANNEL_LABELS, instagram_story: "Instagram story" };

const POST_STATUS: StatusPreset = {
  queued: { tone: "neutral", label: "Queued" },
  sending: { tone: "info", label: "Sending" },
  posted: { tone: "success", label: "Posted" },
  failed: { tone: "danger", label: "Failed" },
  skipped: { tone: "warning", label: "Skipped" },
  cancelled: { tone: "neutral", label: "Cancelled" },
};

const LINK = "font-medium text-teal-strong underline-offset-2 hover:underline";

/** A post link from a channel's reply, shown only when it is a plain https address. */
const safePostUrl = (url: string | null) => (url && /^https:\/\//i.test(url) ? url : null);

/**
 * "Posted to" on an item's Command Centre page (social.publish_ticks): before the item goes live, the "Also post to"
 * ticks (for staff with the item's own permission); afterwards one line per channel from the Posted to log. Hidden
 * while social.publish_ticks or social.posting is off; while only the type's switch is off, lines already posted still show.
 */
export async function SocialPostedToCard({ source, canChoose }: { source: SocialSource & { type: SocialContentType }; canChoose: boolean }) {
  if (!(await featureOn("social.publish_ticks"))) return null;
  const [typeOn, item, lines] = await Promise.all([socialTicksShown(source.type), findSocialItem(source), loadSocialItemPosts(source)]);
  if (!item || (!typeOn && !lines.length)) return null;
  const logLink = (
    <Link href={postedToLogHref(source)} className={LINK}>
      See in Posted to log
    </Link>
  );

  if (lines.length) {
    return (
      <SectionCard title="Posted to" headingLevel="h2" footer={logLink}>
        <ul className="space-y-3 text-sm" data-testid="social-posted-to">
          {lines.map((row) => ({ ...row, postUrl: safePostUrl(row.externalUrl) })).map((line) => (
            <li key={line.id} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-foreground">{CHANNEL_LABELS[line.channel]}</span>
                <StatusBadge status={line.status} overrides={POST_STATUS} size="sm" />
                {line.action === "url_deleted" ? <span className="text-xs text-muted-foreground">(page removed)</span> : null}
              </div>
              {line.postedAt ? (
                <p className="text-xs text-muted-foreground">
                  <DateText value={line.postedAt} mode="datetime" />
                </p>
              ) : null}
              {line.postUrl ? (
                <a href={line.postUrl} target="_blank" rel="noopener noreferrer" className={`inline-flex items-center gap-1 ${LINK}`}>
                  Open post
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : null}
              {line.error && line.status !== "posted" ? <p className="text-xs text-muted-foreground">{line.error}</p> : null}
            </li>
          ))}
        </ul>
      </SectionCard>
    );
  }

  if (!item.eligible) {
    return (
      <SectionCard title="Posted to" headingLevel="h2">
        <p className="text-sm text-muted-foreground">
          {source.type === "notice" ? "Only our own notices for the public website are posted (never partner requests or portal-only notices)." : "This item cannot be posted."}
        </p>
      </SectionCard>
    );
  }

  if (item.everPublished) {
    return (
      <SectionCard title="Posted to" headingLevel="h2" footer={logLink}>
        <p className="text-sm text-muted-foreground">Nothing was posted for this item.</p>
      </SectionCard>
    );
  }

  const chosen = await loadSocialChoice(source);
  const description = `When it goes live (on publishing or approval). Defaults for ${SOCIAL_CONTENT_TYPE_LABELS[source.type].toLowerCase()} are set on Post everywhere, Defaults.`;
  if (canChoose && item.choosable) {
    const options = await socialTickOptions(source.type, chosen);
    return (
      <SectionCard title="Posted to" headingLevel="h2" description={description}>
        <SocialChoicesForm sourceType={source.type} sourceId={source.id} options={options} />
      </SectionCard>
    );
  }

  const channels = await resolveSocialChannels(source, true);
  return (
    <SectionCard title="Posted to" headingLevel="h2" description={description}>
      <p className="text-sm text-foreground">{channels.length ? `Will also be posted to ${channels.map((c) => SOCIAL_TICK_CHANNEL_LABELS[c]).join(", ")}.` : "Will not be posted anywhere else."}</p>
    </SectionCard>
  );
}

/** The card for a CMS entry: requirement posters, news, blog posts and events only (other collections show nothing). */
export function CmsEntryPostedToCard({ collection, entryId, canChoose }: { collection: CmsCollection; entryId: string; canChoose: boolean }) {
  const type = socialTypeForCollection(collection);
  return type ? <SocialPostedToCard source={{ type, id: entryId }} canChoose={canChoose} /> : null;
}
