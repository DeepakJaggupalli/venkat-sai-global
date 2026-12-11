import { Plus } from "lucide-react";
import type { Metadata } from "next";

import { TemplateList } from "@/components/admin/whatsapp-batches/template-list";
import { PageHeader } from "@/components/shared/page-header";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { LIBRARY_PERMISSIONS, TEMPLATES_PATH, WHATSAPP_PATH } from "@/modules/whatsapp-batches/rules";
import { canEditTemplates, listTemplates } from "@/modules/whatsapp-batches/templates";

import { staffTimeZone } from "../../pipeline/_shared/server";

export const metadata: Metadata = { title: "WhatsApp templates" };

/** The template library. Staff who manage notification templates edit it; recruiters see it read-only. */
export default async function WhatsappTemplatesPage() {
  await requireFeature("ops.whatsapp_batches");
  const ctx = await requireStaff([...LIBRARY_PERMISSIONS], "any");
  const templates = await listTemplates(ctx, { activeOnly: false });
  const canEdit = canEditTemplates(ctx);
  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp templates"
        description="The messages staff can send to many people. Each template can have English, Hindi and Telugu text; a batch uses one language."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "WhatsApp messages", href: WHATSAPP_PATH }, { label: "Templates" }]}
        actions={canEdit ? [{ label: "New template", href: `${TEMPLATES_PATH}/new`, icon: <Plus /> }] : undefined}
      />
      <TemplateList templates={templates} canEdit={canEdit} timeZone={staffTimeZone(ctx)} />
    </div>
  );
}
