import { ArrowUpRight, PhoneCall } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { SiteLogo, type SiteLogoData } from "@/components/brand/site-logo";
import { ContactIcons, ContactList, MapEmbed, resolveContact, WhatsAppIcon, type ResolvedContact } from "@/components/public/contact-links";
import { InstallAppButton } from "@/components/public/install-app-button";
import { IfFeature } from "@/components/shared/if-feature";
import { CONTACT } from "@/config/contact";
import type { FeatureKey } from "@/config/features";
import { BRAND } from "@/config/site";
import { cn } from "@/lib/utils";
import { CITIES, COUNTRIES, countryPath, GULF_SLUGS, JOBS_ABROAD_PATH, LOCAL_PAGE_PATH, tradePath, TRADE_JOBS_PATH, TRADES } from "@/modules/seo-landing/registry";

import { isExternalHref } from "./nav-utils";
import { DEFAULT_LEGAL_LINKS } from "./portal-config";
import { DEFAULT_FOOTER_COLUMNS, sanitizeFooterLinks, sanitizeHref } from "./public-nav";
import type { FooterColumn, FooterLink, SocialLink, SocialPlatform } from "./types";

export type PublicFooterProps = {
  /** Logo uploaded on the Website look page (null = the standard logo). */
  logo?: SiteLogoData | null;
  /** Link columns (default: Find work, Services, Company). */
  columns?: readonly FooterColumn[];
  /** Contact details (CMS site settings merged over src/config/contact.ts — see resolveContact()). */
  contact?: ResolvedContact;
  /** Social profiles (http(s) links only). */
  social?: readonly SocialLink[];
  /** Copyright holder (default: the registered business behind Venkat Sai Global). */
  legalEntity?: string;
  /** Legal links (default: privacy, terms, cookie preferences, data rights, accessibility, grievance redressal). */
  legalLinks?: readonly FooterLink[];
  /** Switches from Settings, Modules: the install-app button and the jobs abroad link row. */
  showInstallApp?: boolean;
  showJobsAbroad?: boolean;
  /** Link to the before-you-fly checklist (its own switch in Modules). */
  showBeforeYouFly?: boolean;
  /** Public website new look (switch site.new_look); off = the previous footer look. */
  newLook?: boolean;
};

const SOCIAL_LABEL: Record<SocialPlatform, string> = {
  linkedin: "LinkedIn",
  facebook: "Facebook",
  instagram: "Instagram",
  youtube: "YouTube",
  x: "X",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
  other: "Website",
};

/** Kept out of the component body so rendering stays pure. */
function currentYear(): number {
  return new Date().getFullYear();
}

function FooterAnchor({ link, className, children }: { link: FooterLink; className?: string; children?: ReactNode }) {
  const external = isExternalHref(link.href);
  const content = children ?? link.title;
  if (external) {
    return (
      <a href={link.href} target="_blank" rel="noopener noreferrer" className={className}>
        {content}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  return (
    <Link href={link.href} className={className}>
      {content}
    </Link>
  );
}

const LINK_CLASS = "inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline";
/** Column headings: small uppercase labels over a hairline, like the headings of a spec sheet. */
const HEADING_CLASS = "border-b border-border pb-3 text-xs font-semibold tracking-[0.12em] text-foreground uppercase";
/** White pill with a hairline (WhatsApp channel, call back, the free tools row). */
const PILL_CLASS =
  "group inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-4 py-2 text-sm font-semibold text-foreground transition-[border-color,transform] duration-150 hover:-translate-y-px hover:border-[var(--pub-line-strong)] motion-reduce:hover:translate-y-0";

/**
 * The previous footer look (switch site.new_look off): plain column headings, a pill that only changes its border on
 * hover, and one row with a text link per free tool.
 */
const CLASSIC_LINK_CLASS = "inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground";
const CLASSIC_HEADING_CLASS = "text-sm font-semibold text-foreground";
const CLASSIC_PILL_CLASS = "group inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-[#c9cdd5]";

/** The free worker tools under the footer, each behind its own switch (Settings, Modules). */
const FOOTER_TOOLS: readonly { feature: FeatureKey; href: string; label: string; testId: string }[] = [
  { feature: "site.practice_tests", href: "/practice-tests", label: "Free practice tests for trades", testId: "footer-practice-tests" },
  { feature: "site.prep_guide", href: "/prepare", label: "Interview and trade test guide", testId: "footer-prep-guide" },
  { feature: "site.offer_check", href: "/check-my-offer", label: "Check your job offer before you sign", testId: "footer-offer-check" },
  { feature: "site.how_it_works", href: "/how-it-works", label: "How it works, from applying to travel", testId: "footer-how-it-works" },
  { feature: "site.worker_questions", href: "/faqs/workers", label: "Questions workers asked, answered by our office", testId: "footer-worker-questions" },
  { feature: "site.worker_tools", href: "/tools", label: "All free tools for workers", testId: "footer-worker-tools" },
  { feature: "site.app_page", href: "/app", label: "Get the app on your phone", testId: "footer-app" },
];

/** Always offered next to the legal links: CC BY photographs must be credited. */
const IMAGE_CREDITS_LINK: FooterLink = { title: "Image credits", href: "/legal/image-credits" };

/**
 * Public website footer: steel-grey band (uppercase column labels over hairlines) with the brand, quick contact buttons, the WhatsApp channel (or
 * the CMS group link), link columns, every phone number and email, the Google Map, legal links (always with
 * "Image credits") and copyright. Nothing is invented: contact details come from the business config / CMS.
 */
export function PublicFooter({ columns = DEFAULT_FOOTER_COLUMNS, contact = resolveContact(null), social = [], legalEntity = BRAND.legalEntity, legalLinks = DEFAULT_LEGAL_LINKS, showInstallApp = true, showJobsAbroad = true, showBeforeYouFly = true, newLook = true, logo = null }: PublicFooterProps) {
  const headingClass = newLook ? HEADING_CLASS : CLASSIC_HEADING_CLASS;
  const pillClass = newLook ? PILL_CLASS : CLASSIC_PILL_CLASS;
  const safeColumns = columns.map((column) => ({ title: column.title, links: sanitizeFooterLinks(column.links) })).filter((column) => column.links.length > 0);
  const safeSocial = social.map((link) => ({ ...link, href: sanitizeHref(link.href) })).filter((link): link is SocialLink => !!link.href && isExternalHref(link.href));
  const safeLegal = sanitizeFooterLinks(legalLinks);
  const legal = safeLegal.some((l) => l.href === IMAGE_CREDITS_LINK.href) ? safeLegal : [...safeLegal, IMAGE_CREDITS_LINK];
  const channelUrl = contact.whatsappGroupUrl ?? CONTACT.whatsappChannelUrl;
  const hasStaffCheckLink = safeColumns.some((column) => column.links.some((link) => link.href === "/verify-staff"));

  return (
    <footer className="border-t border-border bg-surface-subtle" aria-labelledby="site-footer-title">
      <h2 id="site-footer-title" className="sr-only">
        {BRAND.name} — site information
      </h2>

      <div className="container-page grid gap-12 pt-16 pb-12 lg:grid-cols-12 lg:gap-10 lg:pt-20">
        <div className="lg:col-span-3">
          <Link href="/" className="inline-flex rounded-md">
            <span className="sr-only">{`${BRAND.name} home`}</span>
            <SiteLogo logo={logo} decorative className="h-9 w-auto" />
          </Link>
          <p className="mt-5 max-w-sm text-[15px] leading-7 text-muted-foreground">
            {contact.businessName}, Autonagar, Visakhapatnam. Training, trade testing and overseas placement for skilled tradespeople.
          </p>
          <ContactIcons contact={contact} className="mt-6" />
          {channelUrl ? (
            <a
              href={channelUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(pillClass, "mt-6")}
              data-testid="footer-whatsapp-group"
            >
              <WhatsAppIcon className="size-5 shrink-0 text-green-strong" />
              {contact.whatsappGroupUrl ? "Join our WhatsApp group" : "Follow our WhatsApp channel"}
              <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
          {showInstallApp ? <InstallAppButton className="mt-4" /> : null}
          {safeSocial.length > 0 && (
            <ul role="list" aria-label="Social media" className="mt-6 flex flex-wrap gap-2">
              {safeSocial.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center rounded-full border border-border bg-white px-3.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {link.label?.trim() || SOCIAL_LABEL[link.platform]}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        {safeColumns.length > 0 && (
          <nav aria-label="Footer" className="lg:col-span-5">
            <div className={cn("grid grid-cols-2 gap-x-6 gap-y-10", safeColumns.length >= 3 && "sm:grid-cols-3")}>
              {safeColumns.map((column) => (
                <div key={column.title} className="min-w-0">
                  <h3 className={headingClass}>{column.title}</h3>
                  <ul role="list" className="mt-4 space-y-3">
                    {column.links.map((link) => (
                      <li key={`${column.title}:${link.href}`}>
                        <FooterAnchor link={link} className={newLook ? LINK_CLASS : CLASSIC_LINK_CLASS} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </nav>
        )}

        <div className="min-w-0 lg:col-span-4">
          <h3 className={headingClass}>Contact</h3>
          <ContactList contact={contact} className="mt-4" />
          <IfFeature feature="site.callbacks">
            <Link href="/call-back" className={cn(pillClass, "mt-4")} data-testid="footer-call-back">
              <PhoneCall aria-hidden="true" className="size-4 shrink-0 text-teal-strong" />
              Request a call back
            </Link>
          </IfFeature>
          <MapEmbed contact={contact} className="mt-6 bg-white" frameClassName="aspect-[16/9] sm:aspect-[16/9]" />
        </div>
      </div>

      {showJobsAbroad ? <JobsAbroadLinks showBeforeYouFly={showBeforeYouFly} titleClass={newLook ? "text-xs font-semibold tracking-[0.12em] text-foreground uppercase" : CLASSIC_HEADING_CLASS} /> : null}

      {newLook ? (
        // Free worker tools, one row of pills. Each link follows only its own switch (not the jobs abroad pages); the row
        // hides itself (CSS :has) while every one of them is off.
        <div className="hidden border-t border-border has-[a]:block">
          <ul role="list" aria-label="Free tools for workers" className="container-page flex flex-wrap gap-2 py-6">
            {FOOTER_TOOLS.map((tool) => (
              <IfFeature key={tool.href} feature={tool.feature}>
                <li>
                  <Link href={tool.href} className={PILL_CLASS} data-testid={tool.testId}>
                    {tool.label}
                  </Link>
                </li>
              </IfFeature>
            ))}
          </ul>
        </div>
      ) : (
        // The previous look: one row per free tool, each following only its own switch.
        FOOTER_TOOLS.map((tool) => (
          <IfFeature key={tool.href} feature={tool.feature}>
            <div className="border-t border-border">
              <div className="container-page py-6 text-sm">
                <Link href={tool.href} className="font-semibold text-teal-strong hover:underline" data-testid={tool.testId}>
                  {tool.label}
                </Link>
              </div>
            </div>
          </IfFeature>
        ))
      )}

      <div className="border-t border-border">
        {/* Extra bottom padding on phones keeps the legal links clear of the floating WhatsApp button. */}
        <div className="container-page flex flex-col gap-5 pt-6 pb-24 lg:flex-row lg:items-center lg:justify-between lg:pb-8">
          <div className="space-y-1 text-xs leading-5 text-muted-foreground">
            <p>
              © {currentYear()} {legalEntity}. All rights reserved.
            </p>
            <p>Candidates never pay to apply or to be placed through Venkat Sai.</p>
            {/* Always shown while the switch is on, even when a footer saved in Content has no Verify our staff link. */}
            {hasStaffCheckLink ? null : (
              <IfFeature feature="site.staff_check">
                <p>
                  Contacted by someone who says they are from Venkat Sai?{" "}
                  <Link href="/verify-staff" className="font-semibold text-teal-strong hover:underline" data-testid="footer-verify-staff">
                    Verify our staff
                  </Link>
                </p>
              </IfFeature>
            )}
          </div>
          {legal.length > 0 && (
            <nav aria-label="Legal" className="lg:pr-20">
              <ul role="list" className="flex flex-wrap gap-x-5 gap-y-2">
                {legal.map((link) => (
                  <li key={link.href}>
                    <FooterAnchor link={link} className="rounded-sm text-xs text-muted-foreground transition-colors hover:text-foreground" />
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>
      </div>
    </footer>
  );
}

/** "Jobs abroad" row: the country, city and trade landing pages (fixed links; the columns above come from the CMS). */
function JobsAbroadLinks({ showBeforeYouFly, titleClass }: { showBeforeYouFly: boolean; titleClass: string }) {
  const groups = [
    { title: "Jobs by country", links: COUNTRIES.filter((c) => GULF_SLUGS.has(c.slug)).map((c) => ({ href: countryPath(c.slug), label: `Jobs in ${c.name}` })) },
    { title: "Gulf cities", links: CITIES.map((c) => ({ href: countryPath(c.slug), label: `Jobs in ${c.name}` })) },
    { title: "Jobs by trade", links: TRADES.slice(0, 8).map((t) => ({ href: tradePath(t.slug), label: `${t.name} jobs abroad` })) },
  ];
  return (
    <nav aria-label="Jobs abroad" className="border-t border-border" data-testid="footer-jobs-abroad">
      <div className="container-page grid gap-6 py-8 md:grid-cols-3">
        {groups.map((g) => (
          <div key={g.title}>
            <p className={titleClass}>{g.title}</p>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
              {g.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="hover:text-foreground hover:underline">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="container-page flex flex-wrap gap-x-4 gap-y-2 pb-8 text-sm">
        <Link href={JOBS_ABROAD_PATH} className="font-semibold text-teal-strong hover:underline">
          All jobs abroad
        </Link>
        <Link href={TRADE_JOBS_PATH} className="font-semibold text-teal-strong hover:underline">
          All trades
        </Link>
        <Link href={LOCAL_PAGE_PATH} className="font-semibold text-teal-strong hover:underline">
          Overseas jobs from Visakhapatnam
        </Link>
        {showBeforeYouFly ? (
          <Link href="/before-you-fly" className="font-semibold text-teal-strong hover:underline">
            Before you fly: checklist
          </Link>
        ) : null}
        <IfFeature feature="site.arabic_phrasebook">
          <Link href="/arabic-for-work" className="font-semibold text-teal-strong hover:underline">
            Arabic for work: phrasebook
          </Link>
        </IfFeature>
      </div>
    </nav>
  );
}
