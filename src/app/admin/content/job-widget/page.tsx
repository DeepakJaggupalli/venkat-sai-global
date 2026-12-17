import type { Metadata } from "next";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { PageHeader } from "@/components/shared/page-header";
import { absoluteUrl } from "@/lib/env";
import { CONTENT_ADMIN_PATHS } from "@/modules/content/links";
import { requireStaff } from "@/modules/identity/authz";
import { widgetBuilderChoices } from "@/modules/job-widget/queries";
import { requireFeature } from "@/modules/settings/feature-gate";

import { JobWidgetBuilder } from "./_components/job-widget-builder";

export const metadata: Metadata = { title: "Job widget" };

/**
 * /admin/content/job-widget: the "latest openings" box for ITIs, polytechnics and partner websites. Staff pick the
 * options, check the live preview and copy the code for the partner. Nothing is stored, so viewing rights are enough.
 * While the widget (or the requirements page it reads from) is switched off, partner sites show a neutral box.
 */
export default async function JobWidgetPage() {
  await requireStaff("content.view");
  await requireFeature("site.job_widget");
  const { trades, countries } = await widgetBuilderChoices();
  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="site.requirements" />
      <PageHeader
        title="Job widget"
        description="A small box with your latest openings that ITIs, polytechnics and partner websites can add to their own pages. Visitors click an opening to see it on our website."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Content", href: CONTENT_ADMIN_PATHS.content }, { label: "Job widget" }]}
      />
      <JobWidgetBuilder siteUrl={absoluteUrl("/")} trades={trades} countries={countries} />
    </div>
  );
}
