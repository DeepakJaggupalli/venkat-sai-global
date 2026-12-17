import type { ReactNode } from "react";

import { PublicFooter } from "@/components/layout/public-footer";
import { PublicHeader } from "@/components/layout/public-header";
import { DEFAULT_FOOTER_COLUMNS, DEFAULT_PUBLIC_NAV } from "@/components/layout/public-nav";
import { getHeaderAccount } from "@/components/layout/shell-data";
import { resolveContact } from "@/components/public/contact-links";
import { PushServiceWorker } from "@/components/public/push/job-alerts";
import { getNavigation, getSiteSettings, getTickerAnnouncement, legalEntityName, toFooterColumns, toLegalLinks, toNavItems, toSocialLinks } from "@/components/public/site-data";
import { WhatsAppFloat } from "@/components/public/whatsapp-float";
import { featureForPath } from "@/config/feature-paths";
import { cn } from "@/lib/utils";
import { enabledFeatures } from "@/modules/settings/feature-gate";

/**
 * Public website layout: header, `<main id="main-content">`, footer and the floating WhatsApp button.
 *
 * Header and footer content comes from the CMS singletons (navigation, site settings) and the active public
 * "ticker" announcement; every source falls back to the built-in defaults (PUBLIC_NAV, standard legal
 * links, the business contact details in src/config/contact.ts) when it is missing or fails to load. Homepage banner
 * announcements are rendered by the homepage itself.
 * Public pages are English for now, hence `lang="en"` regardless of the People Portal language cookie.
 */
export default async function PublicLayout({ children }: { children: ReactNode }) {
  const [account, settings, navigation, announcement, on] = await Promise.all([getHeaderAccount(), getSiteSettings(), getNavigation(), getTickerAnnouncement(), enabledFeatures()]);
  const contact = resolveContact(settings?.contact);
  // Links to switched-off features (Settings, Modules) are hidden, so they never lead to "page not found".
  const allowed = (href: string) => {
    const key = featureForPath(href);
    return !key || on.has(key);
  };
  const savedNav = (toNavItems(navigation) ?? DEFAULT_PUBLIC_NAV).filter((item) => allowed(item.href)).map((item) => (item.children ? { ...item, children: item.children.filter((c) => allowed(c.href)) } : item));
  // The worker tools page is always in the header while its switch is on, even when the navigation saved in Content has no link to it.
  const navItems = on.has("site.worker_tools") && !savedNav.some((item) => item.href === "/tools") ? [...savedNav, { title: "Worker tools", href: "/tools" }] : savedNav;
  const columns = (toFooterColumns(navigation) ?? DEFAULT_FOOTER_COLUMNS).map((c) => ({ ...c, links: c.links.filter((l) => allowed(l.href)) })).filter((c) => c.links.length > 0);
  const legalLinks = toLegalLinks(navigation)?.filter((l) => allowed(l.href));
  const newLook = on.has("site.new_look");
  return (
    // The public website look follows its own switch: off, the layout root has no .pub-site scope (globals.css) and the pages keep the previous look.
    <div lang="en" className={cn(newLook && "pub-site", "flex min-h-dvh flex-col bg-background")}>
      <PublicHeader account={account} navItems={navItems} announcement={announcement} showSendCv={on.has("site.quick_apply")} />
      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      <PublicFooter columns={columns} contact={contact} social={toSocialLinks(settings)} legalEntity={legalEntityName(settings)} legalLinks={legalLinks} showInstallApp={on.has("site.install_app")} showJobsAbroad={on.has("site.landing_pages")} showBeforeYouFly={on.has("site.before_you_fly")} newLook={newLook} />
      {on.has("site.whatsapp_button") ? <WhatsAppFloat e164={contact.whatsapp.e164} /> : null}
      {on.has("site.push_alerts") ? <PushServiceWorker /> : null}
    </div>
  );
}
