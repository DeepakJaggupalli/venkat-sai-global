import { BadgeCheck, FileSignature, Handshake, Scale } from "lucide-react";
import type { Metadata } from "next";

import { FeatureGrid } from "@/components/public/blocks";
import { EnquiryForm } from "@/components/public/forms/enquiry-form";
import { LandingPage } from "@/components/public/landing";
import { Section, SectionHeading } from "@/components/public/section";
import { buildPageMetadata } from "@/components/public/server";
import { PARTNERS_COPY, PARTNERS_SECTIONS } from "@/content/page-text";
import { applyLandingText, applySectionText } from "@/modules/public-text/landing";
import { bodyText } from "@/modules/public-text/runtime";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = buildPageMetadata({
  title: "Become a recruitment partner",
  description: "Verified recruitment agencies work on Venkat Sai Global requirements through the Recruitment Partner Portal, with clear commercial terms and full candidate tracking.",
  path: "/partners",
});

/** Icons of the commercial terms list, in the order of PARTNERS_SECTIONS.terms.items. */
const TERM_ICONS = [FileSignature, Handshake, Scale, BadgeCheck];

export default async function PartnersPage() {
  await requireFeature("site.partners_page");
  // Staff edit this text on Website text (switch site.text_overrides_landing); no override = the text in src/content/page-text.
  const tx = await bodyText("page:/partners");
  const { compliance, terms } = applySectionText(PARTNERS_SECTIONS, tx);
  return (
    <LandingPage copy={applyLandingText(PARTNERS_COPY, tx)}>
      <Section tone="subtle" labelledBy="partners-compliance-title">
        <SectionHeading id="partners-compliance-title" eyebrow={compliance.eyebrow} title={compliance.title} intro={compliance.intro} />
        <FeatureGrid className="mt-10" columns={2} items={compliance.items} />
      </Section>
      <Section tone="white" labelledBy="partners-terms-title">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          <div>
            <SectionHeading id="partners-terms-title" eyebrow={terms.eyebrow} title={terms.title} intro={terms.intro} />
            <ul className="mt-8 space-y-5">
              {terms.items.map((item, i) => {
                const Icon = TERM_ICONS[i] ?? BadgeCheck;
                return (
                  <li key={`${item.title}-${i}`} className="flex gap-4">
                    <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-navy text-white">
                      <Icon className="size-5" />
                    </span>
                    <div>
                      <h3 className="font-heading text-base font-semibold text-navy">{item.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
          <div id="partner-enquiry" className="scroll-mt-24">
            <EnquiryForm type="partner" sourcePage="/partners" formId="partners_landing" heading="Partnership enquiry" defaultSubject="Recruitment partnership" intro="Questions before you apply? Our partnerships team will reply." />
          </div>
        </div>
      </Section>
    </LandingPage>
  );
}
