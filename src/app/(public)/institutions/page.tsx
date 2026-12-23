import type { Metadata } from "next";

import { EnquiryForm } from "@/components/public/forms/enquiry-form";
import { LandingPage } from "@/components/public/landing";
import { Section, SectionHeading } from "@/components/public/section";
import { buildPageMetadata } from "@/components/public/server";
import { INSTITUTIONS_COPY, INSTITUTIONS_SECTIONS } from "@/content/page-text";
import { applyLandingText, applySectionText } from "@/modules/public-text/landing";
import { bodyText } from "@/modules/public-text/runtime";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = buildPageMetadata({
  title: "For institutions",
  description: "Colleges, ITIs and training institutes can publish courses, run campus drives and internships, and connect learners to employers through Venkat Sai Global.",
  path: "/institutions",
});

export default async function InstitutionsPage() {
  await requireFeature("site.institutions_page");
  // Staff edit this text on Website text (switch site.text_overrides_landing); no override = the text in src/content/page-text.
  const tx = await bodyText("page:/institutions");
  const { enquiry } = applySectionText(INSTITUTIONS_SECTIONS, tx);
  return (
    <LandingPage copy={applyLandingText(INSTITUTIONS_COPY, tx)}>
      <Section tone="subtle" labelledBy="institutions-enquiry-title">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          <SectionHeading id="institutions-enquiry-title" eyebrow={enquiry.eyebrow} title={enquiry.title} intro={enquiry.intro} />
          <EnquiryForm type="institution" sourcePage="/institutions" formId="institutions_landing" heading="Institution enquiry" defaultSubject="Institution partnership" />
        </div>
      </Section>
    </LandingPage>
  );
}
