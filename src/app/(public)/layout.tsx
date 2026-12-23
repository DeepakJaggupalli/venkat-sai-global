import type { ReactNode } from "react";

import "./previous-look.css";
import "./theme-presets.css";

import { PublicFooter } from "@/components/layout/public-footer";
import { PublicHeader } from "@/components/layout/public-header";
import { DEFAULT_FOOTER_COLUMNS, DEFAULT_PUBLIC_NAV } from "@/components/layout/public-nav";
import { getHeaderAccount } from "@/components/layout/shell-data";
import { resolveContact } from "@/components/public/contact-links";
import { linkCheckFor } from "@/components/public/link-check";
import { PushServiceWorker } from "@/components/public/push/job-alerts";
import { getNavigation, getSiteSettings, getTickerAnnouncement, legalEntityName, toFooterColumns, toLegalLinks, toNavItems, toSocialLinks } from "@/components/public/site-data";
import { WhatsAppFloat } from "@/components/public/whatsapp-float";
import { A11yBar } from "@/components/a11y/a11y-bar";
import { OfflineToolsSync } from "@/components/pwa/offline-tools-sync";
import { LiveChatHost } from "@/components/live-chat/live-chat-host";
import { getSiteLook } from "@/modules/site-look/queries";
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
  const on = await enabledFeatures();
  // The bar at the top of every page follows its own switch (Settings, Modules), like the homepage banners.
  const [account, settings, navigation, announcement] = await Promise.all([getHeaderAccount(), getSiteSettings(), getNavigation(), on.has("site.announcements") ? getTickerAnnouncement() : Promise.resolve(null)]);
  const contact = resolveContact(settings?.contact);
  // Links to switched-off features (Settings, Modules) are hidden, so they never lead to "page not found".
  const allowed = linkCheckFor(on);
  const savedNav = (toNavItems(navigation) ?? DEFAULT_PUBLIC_NAV).filter((item) => allowed(item.href)).map((item) => (item.children ? { ...item, children: item.children.filter((c) => allowed(c.href)) } : item));
  // The worker tools page is always in the header while its switch is on, even when the navigation saved in Content has no link to it.
  const navItems = on.has("site.worker_tools") && !savedNav.some((item) => item.href === "/tools") ? [...savedNav, { title: "Worker tools", href: "/tools" }] : savedNav;
  const columns = (toFooterColumns(navigation) ?? DEFAULT_FOOTER_COLUMNS).map((c) => ({ ...c, links: c.links.filter((l) => allowed(l.href)) })).filter((c) => c.links.length > 0);
  const legalLinks = toLegalLinks(navigation)?.filter((l) => allowed(l.href));
  const newLook = on.has("site.new_look");
  // Website look (Content, Website look): colour preset class, uploaded logo; each null while its switch is off.
  const look = await getSiteLook();
  return (
    // The public website look follows its own switch: off, the layout root has no .pub-site scope (globals.css) and the pages keep the previous look.
    <div lang="en" className={cn(newLook && "pub-site", look.presetClass, "flex min-h-dvh flex-col bg-background")}>
      {on.has("site.a11y_bar") ? <A11yBar surface="public" /> : null}
      <PublicHeader
        account={account}
        logo={look.logo}
        navItems={navItems}
        announcement={announcement}
        showSendCv={on.has("site.quick_apply")}
        showRequestWorkers={on.has("site.employer_request")}
        showInstallApp={on.has("site.install_app")}
        showPreferences={on.has("site.language_picker")}
        askPreferencesOnFirstVisit={on.has("site.language_first_visit")}
      />
      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      <PublicFooter columns={columns} contact={contact} social={toSocialLinks(settings)} legalEntity={legalEntityName(settings)} legalLinks={legalLinks} showInstallApp={on.has("site.install_app")} showJobsAbroad={on.has("site.landing_pages")} showBeforeYouFly={on.has("site.before_you_fly")} newLook={newLook} logo={look.logo} />
      {on.has("site.whatsapp_button") ? <WhatsAppFloat e164={contact.whatsapp.e164} /> : null}
      {on.has("site.push_alerts") ? <PushServiceWorker /> : null}
      <OfflineToolsSync enabled={on.has("site.offline_tools")} />
      {on.has("site.live_chat") ? <LiveChatHost whatsappE164={contact.whatsapp.e164} aboveWhatsapp={on.has("site.whatsapp_button")} /> : null}
    </div>
  );
}
