import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import { PUBLIC_TEXT_KEY_RE, type PublicTextAction } from "@/db/schema/public-text";
import { LOCALE_LABELS } from "@/i18n/config";
import { env } from "@/lib/env";
import { sp, type SearchParams } from "@/lib/http";
import { CONTENT_ADMIN_PATHS } from "@/modules/content/links";
import { requireStaff } from "@/modules/identity/authz";
import { HISTORY_LIMIT, loadTextHistory } from "@/modules/public-text/queries";
import { historyHref, PUBLIC_TEXT_ADMIN_PATH, scopeFromParam, scopeHref } from "@/modules/public-text/scopes";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Website text history" };

const ACTIONS: Record<PublicTextAction, { label: string; tone: Tone }> = {
  draft_saved: { label: "Draft saved", tone: "info" },
  published: { label: "Published", tone: "success" },
  reverted: { label: "Reverted to original", tone: "neutral" },
  draft_discarded: { label: "Draft discarded", tone: "warning" },
};

function Text({ value, locale, empty }: { value: string | null; locale: string; empty: string }) {
  if (value === null) return <span className="text-muted-foreground">{empty}</span>;
  return (
    <span lang={locale} className="break-words whitespace-pre-line">
      {value}
    </span>
  );
}

/**
 * /admin/content/text/[scope]/history?key=: who changed which text of a page and when, newest first (one key, or the
 * whole page). Text only: the history holds no personal data beyond the staff member's name.
 */
export default async function WebsiteTextHistoryPage({ params, searchParams }: { params: Promise<{ scope: string }>; searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("content.view");
  await requireFeature("site.text_overrides");
  const entry = scopeFromParam((await params).scope);
  if (!entry) notFound();
  const rawKey = sp(await searchParams, "key");
  if (rawKey !== undefined && !PUBLIC_TEXT_KEY_RE.test(rawKey)) notFound();
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const items = await loadTextHistory(entry.scope, rawKey);

  return (
    <div className="space-y-6">
      <PageHeader
        title={rawKey ? `History of ${rawKey}` : `History of ${entry.label}`}
        description={`Every draft, publish, revert and discard, newest first (up to ${HISTORY_LIMIT}).`}
        breadcrumbs={[
          { label: "Command Centre", href: "/admin" },
          { label: "Content", href: CONTENT_ADMIN_PATHS.content },
          { label: "Website text", href: PUBLIC_TEXT_ADMIN_PATH },
          { label: entry.label, href: scopeHref(entry.scope) },
          { label: "History" },
        ]}
        actions={rawKey ? [{ label: "Whole page history", href: historyHref(entry.scope), variant: "outline" as const }] : undefined}
      />

      <SectionCard title="Changes">
        {items.length ? (
          <ol className="divide-y divide-border">
            {items.map((item) => (
              <li key={item.id} className="grid gap-2 py-4 text-sm sm:grid-cols-[12rem_minmax(0,1fr)]" data-testid="public-text-history">
                <div className="space-y-1">
                  <StatusBadge tone={ACTIONS[item.action].tone} size="sm">
                    {ACTIONS[item.action].label}
                  </StatusBadge>
                  <p className="text-xs text-muted-foreground">
                    <DateText value={item.createdAt} mode="datetime" timeZone={timeZone} />
                  </p>
                  <p className="text-xs text-muted-foreground">{item.actorName ?? "A former staff member"}</p>
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="text-xs text-muted-foreground">
                    <span className="font-mono">{item.key}</span> · {LOCALE_LABELS[item.locale].english}
                  </p>
                  <p>
                    <span className="text-xs font-medium text-muted-foreground">{item.action === "draft_saved" || item.action === "draft_discarded" ? "Draft: " : "Live text: "}</span>
                    <Text value={item.value} locale={item.locale} empty="the original text" />
                  </p>
                  <p className="text-muted-foreground">
                    <span className="text-xs font-medium">Live text before: </span>
                    <Text value={item.previousValue} locale={item.locale} empty="the original text" />
                  </p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState variant="plain" title="No changes yet" description="Drafts, publishes and reverts of this text appear here." />
        )}
      </SectionCard>
    </div>
  );
}
