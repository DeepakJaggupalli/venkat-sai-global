import type { Metadata } from "next";

import { CampaignForm } from "@/components/admin/qr-campaigns/campaign-form";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { requireStaff } from "@/modules/identity/authz";
import { QR_CAMPAIGNS_EDIT, QR_CAMPAIGNS_FEATURE, QR_CAMPAIGNS_PATH } from "@/modules/qr-campaigns/labels";
import { requireFeature } from "@/modules/settings/feature-gate";
import { currencyOptions } from "@/modules/taxonomy/queries";

export const metadata: Metadata = { title: "New QR campaign" };

/** /admin/campaigns/new (content.edit): a campaign gets its short link and QR code as soon as it is saved. */
export default async function NewQrCampaignPage() {
  await requireStaff(QR_CAMPAIGNS_EDIT);
  await requireFeature(QR_CAMPAIGNS_FEATURE);
  const currencies = await currencyOptions();

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader
        title="New QR campaign"
        description="One campaign for each place you advertise. After saving you get the QR code, the short link and a printable poster."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "QR campaigns", href: QR_CAMPAIGNS_PATH }, { label: "New campaign" }]}
      />
      <SectionCard title="Campaign">
        <CampaignForm currencies={currencies} />
      </SectionCard>
    </div>
  );
}
