import type { Metadata } from "next";

import { TemplateForm } from "@/components/admin/whatsapp-batches/template-form";
import { PageHeader } from "@/components/shared/page-header";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { stopLines } from "@/modules/whatsapp-batches/queries";
import { TEMPLATE_EDIT_PERMISSION, TEMPLATES_PATH, WHATSAPP_PATH } from "@/modules/whatsapp-batches/rules";

export const metadata: Metadata = { title: "New WhatsApp template" };

/** A template of our own (notifications.templates). */
export default async function NewWhatsappTemplatePage() {
  await requireFeature("ops.whatsapp_batches");
  await requireStaff(TEMPLATE_EDIT_PERMISSION);
  return (
    <div className="space-y-6">
      <PageHeader
        title="New WhatsApp template"
        description="Write the English text first. Add Hindi and Telugu only when a native speaker has checked them."
        breadcrumbs={[
          { label: "Command Centre", href: "/admin" },
          { label: "WhatsApp messages", href: WHATSAPP_PATH },
          { label: "Templates", href: TEMPLATES_PATH },
          { label: "New template" },
        ]}
      />
      <TemplateForm kind="own" stopLines={stopLines()} />
    </div>
  );
}
