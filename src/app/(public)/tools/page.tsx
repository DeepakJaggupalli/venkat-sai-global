import { ShieldCheck } from "lucide-react";
import type { Metadata } from "next";

import { toolIcon } from "@/components/brand/tool-icons";
import { JsonLd } from "@/components/public/json-ld";
import { LanguageSwitch } from "@/components/public/language-switch";
import { PageHero } from "@/components/public/page-hero";
import { publicLocaleProps } from "@/components/public/public-locale";
import { buildPageMetadata } from "@/components/public/server";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { ToolCard } from "@/components/public/tools/tool-card";
import { SaveOfflineCard } from "@/components/pwa/save-offline-card";
import { absoluteUrl } from "@/lib/env";
import type { SearchParams } from "@/lib/http";
import { getPublicRates } from "@/modules/offer-check/rates";
import { breadcrumbJsonLd, webPageJsonLd } from "@/modules/seo-landing/structured-data";
import { featureOn, filterLinks, requireFeature } from "@/modules/settings/feature-gate";
import { canonicalToolsPath, getWorkerToolsT, toolsLanguageAlternates, WORKER_TOOLS_LOCALES } from "@/modules/worker-tools/i18n";
import { CURRENCY_CONVERTER_PATH, toolsPrintCss, WORKER_TOOL_GROUPS, WORKER_TOOLS, WORKER_TOOLS_PATH } from "@/modules/worker-tools/registry";

type Props = { searchParams: Promise<SearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t, locale } = await getWorkerToolsT((await searchParams).lang);
  const metadata = buildPageMetadata({ title: t("hub.meta.title"), description: t("hub.meta.description"), path: canonicalToolsPath(WORKER_TOOLS_PATH, locale) });
  return { ...metadata, alternates: { ...metadata.alternates, languages: toolsLanguageAlternates(WORKER_TOOLS_PATH, absoluteUrl) } };
}

/**
 * /tools (site.worker_tools): every free tool for workers on one page, grouped, each card shown only while its own
 * switch is on (the converter also needs at least one exchange rate). English, Hindi and Telugu (`?lang=`).
 */
export default async function WorkerToolsPage({ searchParams }: Props) {
  await requireFeature("site.worker_tools");
  const { t, locale } = await getWorkerToolsT((await searchParams).lang);
  const [allowed, rates, ownIcons] = await Promise.all([filterLinks(WORKER_TOOLS), getPublicRates(), featureOn("site.tool_icons")]);
  // Our own tool icons while site.tool_icons is on; off = each tool's lucide icon, as before.
  const tools = allowed
    .filter((tool) => tool.href !== CURRENCY_CONVERTER_PATH || rates.length > 0)
    .map((tool) => ({
      ...tool,
      icon: ownIcons ? toolIcon(tool.id, tool.icon) : tool.icon,
      link: tool.lang ? `${tool.href}?lang=${locale}` : tool.href,
      title: t(`tool.${tool.id}.title`),
      text: t(`tool.${tool.id}.text`),
    }));
  const groups = WORKER_TOOL_GROUPS.map((group) => ({ group, tools: tools.filter((tool) => tool.group === group) })).filter((g) => g.tools.length > 0);
  const url = absoluteUrl(canonicalToolsPath(WORKER_TOOLS_PATH, locale));

  return (
    <div id="worker-tools" {...publicLocaleProps(locale)}>
      <style>{toolsPrintCss("worker-tools")}</style>
      <JsonLd
        data={[
          breadcrumbJsonLd([
            { name: t("breadcrumbHome"), url: absoluteUrl("/") },
            { name: t("hub.breadcrumb"), url },
          ]),
          webPageJsonLd({ name: t("hub.title"), description: t("hub.meta.description"), url, inLanguage: locale }),
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: t("hub.title"),
            itemListElement: tools.map((tool, i) => ({ "@type": "ListItem", position: i + 1, name: tool.title, url: absoluteUrl(tool.link) })),
          },
        ]}
      />
      <PageHero
        eyebrow={t("hub.eyebrow")}
        title={t("hub.title")}
        intro={<p>{t("hub.intro")}</p>}
        breadcrumbs={[{ label: t("breadcrumbHome"), href: "/" }, { label: t("hub.breadcrumb") }]}
        actions={<PrintButton label={t("print")} />}
        after={<LanguageSwitch path={WORKER_TOOLS_PATH} locale={locale} locales={WORKER_TOOLS_LOCALES} label={t("language.label")} />}
      />

      <section className="bg-surface-subtle py-12 sm:py-16">
        <div className="container-page space-y-12">
          <p className="flex items-start gap-2 rounded-3xl border border-border bg-white p-6 text-base font-medium text-foreground" data-testid="tools-never-pay">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
            {t("neverPay")}
          </p>
          <SaveOfflineCard locale={locale} />
          {groups.length ? (
            groups.map(({ group, tools: list }) => (
              <section key={group} aria-labelledby={`tools-${group}`} className="space-y-5" data-testid={`tools-group-${group}`}>
                <div className="space-y-1">
                  <h2 id={`tools-${group}`} className="font-heading text-2xl font-semibold text-foreground">
                    {t(`hub.group.${group}.title`)}
                  </h2>
                  <p className="text-base text-muted-foreground">{t(`hub.group.${group}.text`)}</p>
                </div>
                <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {list.map((tool) => (
                    <li key={tool.id}>
                      <ToolCard href={tool.link} icon={tool.icon} title={tool.title} text={tool.text} openLabel={t("hub.open")} testId={`tool-${tool.id}`} />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <p className="rounded-3xl border border-dashed border-border bg-white p-6 text-base text-muted-foreground" data-testid="tools-empty">
              {t("hub.empty")}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
