import { ExternalLink, Send } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionForm } from "@/components/admin/action-form";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { DEFAULT_SEO } from "@/config/site";
import { absoluteUrl } from "@/lib/env";
import { indexNowEnabled } from "@/lib/indexnow";
import { getSingleton } from "@/modules/content/queries";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { CITIES, COUNTRIES, countryPath, JOBS_ABROAD_PATH, LOCAL_PAGE_PATH, TRADE_JOBS_PATH, tradePath, TRADES } from "@/modules/seo-landing/registry";
import { verificationCodes } from "@/modules/seo-landing/verification";
import { featureOn } from "@/modules/settings/feature-gate";

import { saveVerificationAction, sendLandingPagesAction } from "./actions";

export const metadata: Metadata = { title: "Search engines" };

const LINK = "font-medium text-navy underline underline-offset-4";

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex items-center gap-1`}>
      {children}
      <ExternalLink aria-hidden="true" className="size-3.5" />
    </a>
  );
}

function CodeState({ label, code, fromServer }: { label: string; code: string; fromServer: boolean }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium">{label}:</span>
      {code ? <StatusBadge tone="success">{fromServer ? "Set on the server" : "Saved"}</StatusBadge> : <StatusBadge tone="warning">Not added yet</StatusBadge>}
    </p>
  );
}

/**
 * /admin/seo: everything for Google and Bing in one place: ownership codes (no code change or server access needed),
 * the sitemap to submit, instant indexing for Bing (IndexNow) and the search landing pages.
 */
export default async function SearchEnginesPage() {
  const ctx = await requireStaff("settings.view");
  const canManage = staffCan(ctx, "settings.manage");
  const [codes, indexNowOn, homepage] = await Promise.all([verificationCodes(), featureOn("seo.indexnow"), getSingleton("homepage").catch(() => null)]);
  // What Google shows for the homepage: the SEO fields of the Homepage content, else the built-in defaults.
  const homeTitle = homepage?.entry.seo?.title?.trim() || DEFAULT_SEO.title;
  const homeDescription = homepage?.entry.seo?.description?.trim() || DEFAULT_SEO.description;
  const customTitle = Boolean(homepage?.entry.seo?.title?.trim());
  const live = indexNowEnabled();
  const home = absoluteUrl("/");
  const sitemap = absoluteUrl("/sitemap.xml");

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <PageHeader
        title="Search engines"
        description="Get the website into Google and Bing: prove you own it, send the sitemap, and let Bing know about new pages straight away. Being listed is free; how high a page shows is decided by the search engines."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Search engines" }]}
      />

      <SectionCard title="1. Prove you own the website" description="Do this once for Google and once for Bing. Nothing on the website changes for visitors.">
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          <li>
            Google: open <Out href="https://search.google.com/search-console">Google Search Console</Out>, add a property of type <strong>URL prefix</strong> with <span className="font-mono">{home}</span>, choose <strong>HTML tag</strong> and copy it.
          </li>
          <li>
            Bing: open <Out href="https://www.bing.com/webmasters">Bing Webmaster Tools</Out>. The easiest way is <strong>Import from Google Search Console</strong> once Google is done; otherwise add the site and choose <strong>HTML Meta Tag</strong>.
          </li>
          <li>Paste the tag (or just the code inside it) below and press Save. Then press Verify on the Google or Bing page.</li>
        </ol>
        <div className="mt-4 space-y-1">
          <CodeState label="Google" code={codes.google} fromServer={codes.googleFromServer} />
          <CodeState label="Bing" code={codes.bing} fromServer={codes.bingFromServer} />
        </div>
        {canManage ? (
          <div className="mt-4">
            <ActionForm
              action={saveVerificationAction}
              submitLabel="Save codes"
              testId="verification-form"
              fields={[
                { name: "google", label: "Google Search Console tag or code", optional: true, defaultValue: codes.googleFromServer ? "" : codes.google, placeholder: '<meta name="google-site-verification" content="..." />' },
                { name: "bing", label: "Bing Webmaster Tools tag or code", optional: true, defaultValue: codes.bingFromServer ? "" : codes.bing, placeholder: '<meta name="msvalidate.01" content="..." />' },
              ]}
            />
          </div>
        ) : (
          <p className="mt-4 text-sm text-muted-foreground">Ask a Super Admin to add the codes.</p>
        )}
      </SectionCard>

      <SectionCard title="2. Send the sitemap" description="The sitemap lists every public page and updates itself when you add jobs, posters, courses or articles.">
        <p className="text-sm">
          Sitemap: <Out href={sitemap}>{sitemap}</Out>
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
          <li>
            In Google Search Console, open <strong>Sitemaps</strong>, type <span className="font-mono">sitemap.xml</span> and press Submit.
          </li>
          <li>
            In Bing Webmaster Tools, open <strong>Sitemaps</strong>, press <strong>Submit sitemap</strong> and paste the address above.
          </li>
        </ul>
      </SectionCard>

      <SectionCard title="3. Instant updates for Bing (IndexNow)" description="Bing and other IndexNow search engines are told about a new poster the moment it is published, and about changed landing pages once a day. Google reads the sitemap instead.">
        <FeatureOffNotice feature="seo.indexnow" />
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">Status:</span>
          {!live ? <StatusBadge tone="neutral">Only on the live website</StatusBadge> : indexNowOn ? <StatusBadge tone="success">On</StatusBadge> : <StatusBadge tone="warning">Switched off</StatusBadge>}
        </p>
        {canManage && live && indexNowOn ? (
          <div className="mt-4">
            <ActionButton action={sendLandingPagesAction.bind(null, {})} variant="outline" size="default" icon={<Send aria-hidden="true" />} testId="send-landing-pages">
              Send all landing pages now
            </ActionButton>
          </div>
        ) : null}
      </SectionCard>

      <SectionCard title="Homepage in search results" description="The title and text Google and Bing show for your homepage. Put the words people search for first, for example overseas jobs, UAE, Dubai, Saudi Arabia.">
        <div className="rounded-xl border border-border bg-surface-subtle p-4" data-testid="homepage-snippet">
          <p className="text-base font-medium text-[#1a0dab]">{homeTitle}</p>
          <p className="mt-0.5 text-xs text-success-strong">{home}</p>
          <p className="mt-1 text-sm text-muted-foreground">{homeDescription}</p>
        </div>
        <p className="mt-3 text-sm">
          {customTitle ? "This title is set in Content, Homepage." : "This is the standard title."} Change it in{" "}
          <Link href="/admin/content/homepage" className={LINK}>
            Content, Homepage
          </Link>{" "}
          (SEO section). Keep the title under 60 letters and the text under 160.
          {customTitle && homeTitle !== DEFAULT_SEO.title ? (
            <>
              {" "}
              Suggested title: <span className="font-medium">{DEFAULT_SEO.title}</span>
            </>
          ) : null}
        </p>
      </SectionCard>

      <SectionCard title="Search landing pages" description="Pages written for searches like jobs in Dubai or welder jobs abroad. They list your current openings automatically.">
        <FeatureOffNotice feature="site.landing_pages" />
        <div className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="font-medium">Main pages</p>
            <ul className="mt-1 space-y-1">
              <li>
                <Link href={JOBS_ABROAD_PATH} target="_blank" className={LINK}>
                  Jobs abroad
                </Link>
              </li>
              <li>
                <Link href={TRADE_JOBS_PATH} target="_blank" className={LINK}>
                  Jobs abroad by trade
                </Link>
              </li>
              <li>
                <Link href={LOCAL_PAGE_PATH} target="_blank" className={LINK}>
                  Overseas jobs from Visakhapatnam
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <p className="font-medium">Countries and Gulf cities ({COUNTRIES.length + CITIES.length})</p>
            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {[...COUNTRIES, ...CITIES].map((p) => (
                <li key={p.slug}>
                  <Link href={countryPath(p.slug)} target="_blank" className={LINK}>
                    {p.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="sm:col-span-2">
            <p className="font-medium">Trades ({TRADES.length})</p>
            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {TRADES.map((t) => (
                <li key={t.slug}>
                  <Link href={tradePath(t.slug)} target="_blank" className={LINK}>
                    {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">Country and trade pages together (for example welder jobs in Qatar) appear in search only while that country has openings for the trade.</p>
      </SectionCard>
    </div>
  );
}
