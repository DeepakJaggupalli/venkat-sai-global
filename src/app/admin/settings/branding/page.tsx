import type { Metadata } from "next";
import Link from "next/link";

import { EmailPreview } from "@/components/admin/branding/email-preview";
import { LookUses, type LookUse } from "@/components/admin/branding/look-uses";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import type { SettingKey } from "@/config/settings";
import { loadEmailLook } from "@/modules/branding/email-look";
import { sampleEmail } from "@/modules/branding/samples";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

import { DownloadLink } from "../_components/download-link";
import { SETTINGS_CRUMB } from "../_components/settings-nav";
import { SettingsGroupCard } from "../_components/settings-group-card";
import { loadSettingStates } from "../_lib/settings-admin";

export const metadata: Metadata = { title: "Letterhead and emails" };

const LETTERHEAD_KEYS = ["letterhead.tagline", "letterhead.registration_line", "letterhead.footer_line", "letterhead.show_contact"] as const satisfies readonly SettingKey[];
const EMAIL_KEYS = ["email_look.footer_line", "email_look.show_contact"] as const satisfies readonly SettingKey[];

/**
 * Settings, Letterhead and emails (settings.view; changes need settings.manage; switch brand.look): the one letterhead
 * on certificates, letters, packs and reports, and the refreshed notification email. Each use has its own switch on
 * Settings, Modules; while one is off that output keeps its previous look.
 */
export default async function BrandingPage() {
  const ctx = await requireStaff("settings.view");
  await requireFeature("brand.look");
  const canManage = staffCan(ctx, "settings.manage");
  const [on, states, look] = await Promise.all([enabledFeatures(), loadSettingStates([...LETTERHEAD_KEYS, ...EMAIL_KEYS]), loadEmailLook()]);
  const email = sampleEmail(look);

  const uses: LookUse[] = [
    {
      key: "documents",
      label: "Certificates and letters",
      description: "The letterhead replaces the old header of letters (with its footer) and the brand line inside the certificate frame. Reference, verification code, QR code and wording stay the same.",
      on: on.has("brand.letterhead_documents"),
    },
    {
      key: "packs",
      label: "Day packs and employer shortlist PDFs",
      description: "Cover and summary pages of test, interview and training day packs, and the profile sheet of shortlist PDFs. Merged CVs and certificates are not changed.",
      on: on.has("brand.letterhead_packs"),
    },
    {
      key: "reports",
      label: "Owner report and attendance sheets",
      description: "The first page of the owner report PDF and every attendance sheet page.",
      on: on.has("brand.letterhead_reports"),
    },
    {
      key: "email",
      label: "Notification emails",
      description: "Logo, office contact line and your footer line in every notification email. Sign-in emails and the backup email keep their own look.",
      on: on.has("brand.email_refresh"),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Letterhead and emails"
        description="One letterhead for the PDFs we print and send, and the look of notification emails. Blank lines are not printed, so nothing is added that you have not typed."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, SETTINGS_CRUMB, { label: "Letterhead and emails" }]}
        actions={[<DownloadLink key="sample" href="/admin/settings/branding/sample" label="Download a sample letter" testId="branding-sample" />]}
      />

      <SectionCard
        title="Where it is used"
        description={
          <>
            Each use has its own switch on{" "}
            <Link href="/admin/settings/modules" className="font-medium text-teal-strong underline-offset-4 hover:underline">
              Settings, Modules
            </Link>
            . Invoices, ID cards and merged CV or visa packs keep their own layout.
          </>
        }
        flush
      >
        <LookUses items={uses} />
      </SectionCard>

      <SettingsGroupCard
        group="Letterhead"
        description="The office address and the contact line come from the website contact details (Content, Site settings). Type a registration line only for a registration we hold and have checked; leave it blank otherwise."
        keys={[...LETTERHEAD_KEYS]}
        states={states}
        canEdit={canManage}
        currencies={[]}
        countries={[]}
      />

      <SettingsGroupCard
        group="Email look"
        description="Added to the footer of the refreshed notification email. The reason for the email, the preferences link and the unsubscribe link are always kept."
        keys={[...EMAIL_KEYS]}
        states={states}
        canEdit={canManage}
        currencies={[]}
        countries={[]}
      />

      <SectionCard title="Email preview" description="A sample notification as it is sent now. Real emails use their own template words, in the person's language.">
        {look ? null : (
          <Callout tone="neutral" title="The refreshed email is switched off" className="mb-4">
            Notification emails use the previous layout, shown below. Turn on the refreshed email on Settings, Modules.
          </Callout>
        )}
        <EmailPreview html={email.html} text={email.text} />
      </SectionCard>
    </div>
  );
}
