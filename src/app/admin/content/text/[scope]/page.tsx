import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionButton } from "@/components/admin/action-button";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { PublicTextKeyCard } from "@/components/admin/public-text/key-card";
import { PublicTextPreviewBar } from "@/components/admin/public-text/preview-bar";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { env } from "@/lib/env";
import { sp, type SearchParams } from "@/lib/http";
import { CONTENT_ADMIN_PATHS } from "@/modules/content/links";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { publishScopeAction } from "@/modules/public-text/actions";
import { loadScopeTexts } from "@/modules/public-text/queries";
import { historyHref, PUBLIC_TEXT_ADMIN_PATH, scopeFromParam, scopeHref, sectionLabel } from "@/modules/public-text/scopes";
import { requireFeature } from "@/modules/settings/feature-gate";

type Props = { params: Promise<{ scope: string }>; searchParams: Promise<SearchParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const entry = scopeFromParam((await params).scope);
  return { title: entry ? `Website text: ${entry.label}` : "Website text" };
}

/**
 * /admin/content/text/[scope]?section=&changed=1: the texts of one public page, one section at a time (sections are
 * the first part of the key, e.g. "hero"). Per text and language: the original, the live change, the draft and the
 * editor. Unknown scopes are "not found".
 */
export default async function WebsiteTextScopePage({ params, searchParams }: Props) {
  const ctx = await requireStaff("content.view");
  await requireFeature("site.text_overrides");
  const entry = scopeFromParam((await params).scope);
  if (!entry) notFound();
  const query = await searchParams;
  const changedOnly = sp(query, "changed") === "1";
  const can = { canEdit: staffCan(ctx, "content.edit"), canPublish: staffCan(ctx, "content.publish") };
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;

  const all = await loadScopeTexts(entry);
  const drafts = all.reduce((n, item) => n + item.locales.filter((l) => l.draft !== null).length, 0);
  const shown = changedOnly ? all.filter((item) => item.changed || item.hasDraft) : all;
  const sections = [...new Set(shown.map((item) => item.section))];
  const requested = sp(query, "section");
  const section = requested && sections.includes(requested) ? requested : sections[0];
  const items = shown.filter((item) => item.section === section);
  const filter = changedOnly ? "1" : undefined;

  return (
    <div className="space-y-6">
      {entry.kind !== "namespace" ? (
        <div className="space-y-3">
          <FeatureOffNotice feature={entry.kind === "body" ? entry.feature : "site.text_overrides_heroes"} />
        </div>
      ) : null}
      <PageHeader
        title={entry.label}
        description={
          entry.kind === "hero"
            ? "The heading block at the top of this English page. A change shows while the page still uses the original text below; a Hindi or Telugu version shows to visitors who chose that language."
            : entry.kind === "body"
              ? `${entry.note ?? ""} English page: a Hindi or Telugu version shows to visitors who chose that language, others see the English text.`.trim()
              : (entry.note ?? "Every text of this page, in English, Hindi and Telugu. A language without its own change shows its original text.")
        }
        breadcrumbs={[
          { label: "Command Centre", href: "/admin" },
          { label: "Content", href: CONTENT_ADMIN_PATHS.content },
          { label: "Website text", href: PUBLIC_TEXT_ADMIN_PATH },
          { label: entry.label },
        ]}
        actions={[
          { label: "History", href: historyHref(entry.scope), variant: "outline" as const },
          ...(can.canPublish && drafts > 0
            ? [
                <ActionButton
                  key="publish-all"
                  variant="default"
                  action={publishScopeAction.bind(null, { scope: entry.scope })}
                  confirm={{ title: `Publish ${drafts === 1 ? "1 draft" : `${drafts} drafts`}?`, description: "Every saved draft of this page goes live now.", confirmLabel: "Publish" }}
                >
                  Publish all drafts ({drafts})
                </ActionButton>,
              ]
            : []),
        ]}
      />

      <p className="text-sm">
        On the website:{" "}
        <a href={entry.path} target="_blank" rel="noopener noreferrer" className="font-mono text-teal-strong underline-offset-4 hover:underline">
          {entry.path}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        {entry.paths.length > 1 ? <span className="text-muted-foreground"> and {entry.paths.filter((p) => p !== entry.path).join(", ")}</span> : null}
      </p>

      <PublicTextPreviewBar path={entry.path} timeZone={timeZone} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {changedOnly ? "Showing changed texts and drafts only." : `${all.length} texts in ${new Set(all.map((i) => i.section)).size} sections.`}
        </p>
        <Link
          href={scopeHref(entry.scope, { changed: changedOnly ? undefined : "1" })}
          className="text-sm font-medium text-teal-strong underline-offset-4 hover:underline"
        >
          {changedOnly ? "Show all texts" : "Changed only"}
        </Link>
      </div>

      {sections.length > 1 ? (
        <LinkTabs
          label="Page sections"
          activeHref={scopeHref(entry.scope, { section, changed: filter })}
          items={sections.map((s) => ({
            href: scopeHref(entry.scope, { section: s, changed: filter }),
            label: sectionLabel(entry, s),
            count: shown.filter((item) => item.section === s && (item.changed || item.hasDraft)).length || null,
          }))}
        />
      ) : null}

      {items.length ? (
        <div className="space-y-4">
          {items.map((item) => (
            <PublicTextKeyCard
              key={item.key}
              scope={entry.scope}
              item={item}
              english={item.locales.find((l) => l.locale === "en")?.code ?? null}
              timeZone={timeZone}
              can={can}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title={changedOnly ? "No changed texts on this page" : "No texts on this page"}
          description={changedOnly ? "Every text shows its original. Show all texts to change one." : undefined}
          primaryAction={changedOnly ? { label: "Show all texts", href: scopeHref(entry.scope) } : undefined}
        />
      )}
    </div>
  );
}
