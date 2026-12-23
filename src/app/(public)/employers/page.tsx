import { Building2, Users } from "lucide-react";
import type { Metadata } from "next";

import { EnquiryForm } from "@/components/public/forms/enquiry-form";
import { LandingPage } from "@/components/public/landing";
import { CtaLink } from "@/components/public/cta-link";
import { IfLink } from "@/components/public/if-link";
import { Section, SectionHeading } from "@/components/public/section";
import { buildPageMetadata } from "@/components/public/server";
import { EMPLOYERS_COPY, EMPLOYERS_SECTIONS } from "@/content/page-text";
import { REQUIREMENT_KIND_LABELS } from "@/modules/operations/constants";
import { applyLandingText, applySectionText } from "@/modules/public-text/landing";
import { bodyText } from "@/modules/public-text/runtime";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = buildPageMetadata({
  title: "Hire skilled workers from India: manpower supply",
  description: "Bulk, project, contract and overseas hiring through Venkat Sai Global: sourcing, screening, trade testing and mobilisation managed in one Employer Portal.",
  path: "/employers",
});

const MODELS = (Object.keys(REQUIREMENT_KIND_LABELS) as (keyof typeof REQUIREMENT_KIND_LABELS)[]).map((key) => REQUIREMENT_KIND_LABELS[key]);

export default async function EmployersPage() {
  await requireFeature("site.employers_page");
  // Staff edit this text on Website text (switch site.text_overrides_landing); no override = the text in src/content/page-text.
  const tx = await bodyText("page:/employers");
  const { models, enquiry } = applySectionText(EMPLOYERS_SECTIONS, tx);
  return (
    <LandingPage copy={applyLandingText(EMPLOYERS_COPY, tx)}>
      <Section tone="subtle" labelledBy="employers-models-title">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
          <div>
            <SectionHeading id="employers-models-title" eyebrow={models.eyebrow} title={models.title} intro={models.intro} />
            {/* Each button follows its own page's switch (Settings, Modules); the row hides itself (CSS :has) while both are off. */}
            <div className="mt-8 hidden flex-wrap gap-3 has-[a]:flex">
              <IfLink href="/employers/request">
                <CtaLink href="/employers/request" cta="submit_workforce_requirement" location="employers_models" variant="primary" arrow>
                  {models.buttons[0]}
                </CtaLink>
              </IfLink>
              <IfLink href="/requirements/submit">
                <CtaLink href="/requirements/submit" cta="post_requirement_poster" location="employers_models" variant="outline" arrow>
                  {models.buttons[1]}
                </CtaLink>
              </IfLink>
            </div>
          </div>
          <ul className="grid content-start gap-3 sm:grid-cols-2">
            {MODELS.map((label) => (
              <li key={label} className="flex items-center gap-3 rounded-xl border border-border bg-white px-4 py-3.5">
                <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-lg bg-teal-soft text-teal-strong">
                  {label.toLowerCase().includes("individual") ? <Users className="size-4" /> : <Building2 className="size-4" />}
                </span>
                <span className="font-medium text-navy">{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </Section>
      <Section tone="white" labelledBy="employers-enquiry-title">
        <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
          <SectionHeading id="employers-enquiry-title" eyebrow={enquiry.eyebrow} title={enquiry.title} intro={enquiry.intro} />
          <EnquiryForm type="employer" sourcePage="/employers" formId="employers_landing" heading="Employer enquiry" defaultSubject="Hiring enquiry" />
        </div>
      </Section>
    </LandingPage>
  );
}
