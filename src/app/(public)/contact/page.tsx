import { Building2, FileText, Handshake, LifeBuoy, MapPin, Phone, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { CallbackLink } from "@/components/public/callback/callback-link";
import { ContactList, DEFAULT_WHATSAPP_MESSAGE, MapEmbed, WhatsAppIcon } from "@/components/public/contact-links";
import { linkCheck, switchOn } from "@/components/public/server";
import { loadSiteContact } from "@/components/public/services/contact-data";
import { IfFeature } from "@/components/shared/if-feature";
import { telHref, whatsappHref } from "@/config/contact";
import { BRAND } from "@/config/site";
import { cn } from "@/lib/utils";

import { JsonLd } from "../news/_components/json-ld";
import { PublicHero } from "../news/_components/public-hero";
import { abs, listingMetadata, type PageSearchParams } from "../news/_lib/cms";
import { pickParam } from "../news/_lib/text";
import { ContactForm } from "./_components/contact-form";
import { CONTACT_TYPE_VALUES } from "./_lib/enquiry-types";
import { OfficeHoursCard } from "@/components/public/office-hours/office-hours-card";
import { OpenNowBadge } from "@/components/public/office-hours/open-now-badge";
import { loadContactOfficeHours } from "@/modules/office-hours/queries";
import { BranchList } from "@/components/public/branches/branch-list";
import { loadContactBranches } from "@/modules/branches/queries";
import { bodyText } from "@/modules/public-text/runtime";

export const metadata: Metadata = listingMetadata(
  "Contact us",
  "Call, WhatsApp, email or visit Venkat Sai Welding Works and Testing Center, B-Block, Plot D-6, Autonagar, Gajuwaka, Visakhapatnam, about jobs abroad, training, internships or manpower supply.",
  "/contact",
);

const QUICK_LINKS = [
  { href: "/send-cv", title: "Send your CV and trade", description: "Candidates: the quickest way to be considered for our requirements.", icon: <FileText /> },
  { href: "/employers/request", title: "Request manpower", description: "Companies: tell us the trades, numbers and locations you need.", icon: <Building2 /> },
  { href: "/support", title: "Get support", description: "Help with your account, applications or documents.", icon: <LifeBuoy /> },
  { href: "/grievance", title: "Raise a grievance", description: "Formal complaints, with timelines and a grievance officer.", icon: <ShieldAlert /> },
  { href: "/safe-recruitment", title: "Safe recruitment", description: "We never charge candidates. Learn the warning signs of fraud.", icon: <ShieldCheck /> },
];

export default async function ContactPage({ searchParams }: { searchParams: PageSearchParams }) {
  const sp = await searchParams;
  const initialType = pickParam(sp.type, CONTACT_TYPE_VALUES) ?? "general";
  const { contact, legalName } = await loadSiteContact();
  const name = legalName || BRAND.legalEntity;
  const mainPhone = contact.phones[0] ?? contact.whatsapp;
  // The page always shows the address, phone numbers and map; the enquiry form and the quick links follow their switches.
  const [formOn, linkOn] = await Promise.all([switchOn("site.contact_form"), linkCheck()]);
  const quickLinks = QUICK_LINKS.filter((link) => linkOn(link.href));
  // Office hours set by the owner (site.office_hours): null while off or not set, so the page stays as before.
  const office = await loadContactOfficeHours();
  // Our other offices (site.branch_contact): null while off or none is listed, so the page stays as before.
  const branchList = await loadContactBranches();
  // The headings: staff edit them on Website text (switch site.text_overrides_help_pages); no override = src/content/page-text/contact.ts.
  const tx = await bodyText("page:/contact");

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: BRAND.name,
          legalName: name,
          url: abs("/"),
          address: { "@type": "PostalAddress", streetAddress: contact.addressLines.join(", "), addressCountry: "IN" },
          contactPoint: contact.phones.map((p, i) => ({
            "@type": "ContactPoint",
            contactType: "customer support",
            telephone: p.e164,
            ...(i === 0 ? { email: contact.emails[0] } : {}),
          })),
        }}
      />
      <PublicHero
        eyebrow={tx("hero.eyebrow")}
        title={tx("hero.title")}
        description={formOn ? tx("hero.description") : tx("hero.descriptionNoForm")}
        breadcrumbs={[{ label: "Contact" }]}
      >
        {office?.showBadge ? <OpenNowBadge status={office.status} zone={office.zone} className="mt-6" /> : null}
        <div className="mt-8 flex flex-wrap gap-3" data-testid="contact-quick-actions">
          <a
            href={whatsappHref(DEFAULT_WHATSAPP_MESSAGE, contact.whatsapp.e164)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-semibold text-white transition-colors hover:bg-[#26262b]"
          >
            <WhatsAppIcon className="size-5" />
            WhatsApp {contact.whatsapp.display}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <a href={telHref(mainPhone.e164)} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-5 text-sm font-semibold text-foreground transition-colors hover:border-[#c9cdd5] hover:bg-surface-subtle">
            <Phone aria-hidden="true" className="size-4" />
            Call {mainPhone.display}
          </a>
          <a
            href={contact.mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-white px-5 text-sm font-semibold text-foreground transition-colors hover:border-[#c9cdd5] hover:bg-surface-subtle"
          >
            <MapPin aria-hidden="true" className="size-4" />
            Open in Google Maps
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <IfFeature feature="site.callbacks">
            <CallbackLink from="/contact" />
          </IfFeature>
        </div>
      </PublicHero>

      <div className={cn("container-page grid gap-10 py-12 sm:py-16", formOn ? "lg:grid-cols-[minmax(0,1fr)_24rem]" : "max-w-3xl")}>
        {formOn ? (
          <div className="card-surface min-w-0 self-start rounded-3xl p-5 sm:p-8">
            <ContactForm initialType={initialType} />
          </div>
        ) : null}

        <aside className="space-y-6" aria-label="Contact details">
          <section aria-labelledby="contact-details-title" className="card-surface rounded-3xl p-6" data-testid="contact-details">
            <h2 id="contact-details-title" className="font-heading text-lg font-bold tracking-tight text-foreground">
              {tx("details.title")}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">{name}</p>
            <ContactList contact={office ? { ...contact, hours: null } : contact} className="mt-5" />
          </section>

          {office ? <OfficeHoursCard weekly={office.weekly} today={office.today} listed={office.listed} zone={office.zone} /> : null}
          {branchList ? <BranchList heading={branchList.heading} branches={branchList.branches} /> : null}

          <section aria-labelledby="contact-quick-title" className="rounded-3xl border border-border bg-surface-subtle p-6">
            <h2 id="contact-quick-title" className="flex items-center gap-2 font-heading text-lg font-bold tracking-tight text-foreground">
              <Handshake className="size-5 text-teal-strong" aria-hidden="true" />
              {tx("quick.title")}
            </h2>
            <ul className="mt-4 space-y-4">
              {quickLinks.map((link) => (
                <li key={link.href} className="flex gap-3">
                  <span className="mt-0.5 text-teal-strong [&_svg]:size-4" aria-hidden="true">
                    {link.icon}
                  </span>
                  <div>
                    <Link href={link.href} className="font-semibold text-foreground underline-offset-4 hover:underline">
                      {link.title}
                    </Link>
                    <p className="text-sm text-muted-foreground">{link.description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>

      <section aria-labelledby="contact-map-title" className="container-page pt-6 pb-16 sm:pb-24">
        <p className="label-dot">{tx("map.eyebrow")}</p>
        <h2 id="contact-map-title" className="mt-4 font-display text-[2rem] text-foreground sm:text-[2.75rem]">
          {tx("map.title")}
        </h2>
        <p className="mt-3 text-base text-muted-foreground">{contact.addressLines.join(", ")}</p>
        <MapEmbed contact={contact} className="mt-8 shadow-card" frameClassName="sm:aspect-[21/9]" />
      </section>
    </>
  );
}
