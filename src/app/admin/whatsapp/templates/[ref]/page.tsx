import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ActionButton } from "@/components/admin/action-button";
import { TemplateForm } from "@/components/admin/whatsapp-batches/template-form";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { setTemplateActiveAction } from "@/modules/whatsapp-batches/actions";
import { stopLines } from "@/modules/whatsapp-batches/queries";
import { isBuiltInKey, PURPOSE_LABELS, PURPOSE_TONE, TEMPLATE_EDIT_PERMISSION, TEMPLATES_PATH, WHATSAPP_PATH, type TemplateRef } from "@/modules/whatsapp-batches/rules";
import { templateRouteSchema } from "@/modules/whatsapp-batches/schemas";
import { resolveTemplate } from "@/modules/whatsapp-batches/templates";

export const metadata: Metadata = { title: "Edit WhatsApp template" };

/** Edit a template: a standard key (reword it) or the id of one of ours. Archive hides it from new batches. */
export default async function EditWhatsappTemplatePage({ params }: { params: Promise<{ ref: string }> }) {
  await requireFeature("ops.whatsapp_batches");
  await requireStaff(TEMPLATE_EDIT_PERMISSION);
  const parsed = templateRouteSchema.safeParse((await params).ref);
  if (!parsed.success) notFound();
  const ref: TemplateRef = isBuiltInKey(parsed.data) ? parsed.data : `own:${parsed.data.toLowerCase()}`;
  const template = await resolveTemplate(ref);
  if (!template) notFound();
  const lines = stopLines();

  return (
    <div className="space-y-6">
      <PageHeader
        title={template.title}
        description={
          template.standard
            ? "A standard template. Reword it for this office, or keep the standard wording per language."
            : "One of our own templates. Batches already made keep the text they were made with."
        }
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge size="sm" tone={PURPOSE_TONE[template.purpose]}>
              {PURPOSE_LABELS[template.purpose]}
            </StatusBadge>
            {template.isActive ? null : (
              <StatusBadge size="sm" tone="neutral">
                Archived
              </StatusBadge>
            )}
          </div>
        }
        breadcrumbs={[
          { label: "Command Centre", href: "/admin" },
          { label: "WhatsApp messages", href: WHATSAPP_PATH },
          { label: "Templates", href: TEMPLATES_PATH },
          { label: template.title },
        ]}
        actions={
          <ActionButton
            action={setTemplateActiveAction.bind(null, { ref: template.ref, active: !template.isActive })}
            testId="whatsapp-template-archive"
            confirm={
              template.isActive
                ? { title: "Archive this template?", description: "It is no longer offered for new batches. Batches already made keep their text. You can restore it later.", confirmLabel: "Archive" }
                : undefined
            }
          >
            {template.isActive ? "Archive" : "Restore"}
          </ActionButton>
        }
      />
      {template.builtInKey && template.standardBodies ? (
        <TemplateForm
          kind="standard"
          stopLines={lines}
          template={{ key: template.builtInKey, purpose: template.purpose, bodies: template.bodies, standardBodies: template.standardBodies, reworded: template.reworded }}
        />
      ) : template.templateId ? (
        <TemplateForm kind="own" stopLines={lines} template={{ id: template.templateId, title: template.title, purpose: template.purpose, bodies: template.bodies }} />
      ) : null}
    </div>
  );
}
