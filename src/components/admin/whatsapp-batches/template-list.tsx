import { Check, Minus } from "lucide-react";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { ResolvedTemplate } from "@/modules/whatsapp-batches/templates";
import { BUILT_IN_META, LANGUAGE_LABELS, LANGUAGE_VALUES, PURPOSE_LABELS, PURPOSE_TONE, STANDARD_TRANSLATION_NOTE, templatePath } from "@/modules/whatsapp-batches/rules";

function Languages({ template }: { template: ResolvedTemplate }) {
  return (
    <ul className="flex flex-wrap gap-3 text-xs" aria-label="Languages">
      {LANGUAGE_VALUES.map((l) => {
        const has = Boolean(template.bodies[l]);
        return (
          <li key={l} className={has ? "flex items-center gap-1" : "flex items-center gap-1 text-muted-foreground"}>
            {has ? <Check className="size-3.5" aria-hidden="true" /> : <Minus className="size-3.5" aria-hidden="true" />}
            {LANGUAGE_LABELS[l]}
            {has ? null : <span>: no text</span>}
          </li>
        );
      })}
    </ul>
  );
}

function TemplateRow({ template, canEdit, timeZone }: { template: ResolvedTemplate; canEdit: boolean; timeZone: string }) {
  const description = template.builtInKey ? BUILT_IN_META[template.builtInKey].description : null;
  return (
    <li className="flex flex-col gap-3 p-4 lg:flex-row lg:items-start lg:justify-between" data-testid="whatsapp-template-row">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{template.title}</span>
          <StatusBadge size="sm" tone={PURPOSE_TONE[template.purpose]}>
            {PURPOSE_LABELS[template.purpose]}
          </StatusBadge>
          {template.reworded.length ? (
            <StatusBadge size="sm" tone="info" dot={false}>
              Reworded
            </StatusBadge>
          ) : null}
          {template.isActive ? null : (
            <StatusBadge size="sm" tone="neutral">
              Archived
            </StatusBadge>
          )}
        </div>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        <Languages template={template} />
        {template.updatedAt ? (
          <p className="text-xs text-muted-foreground">
            Changed by {template.updatedByName ?? "a former staff member"}, <DateText value={template.updatedAt} timeZone={timeZone} />
          </p>
        ) : null}
        {canEdit ? null : (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Show the English text</summary>
            <p className="mt-2 rounded-lg border border-border bg-surface-subtle p-3 whitespace-pre-wrap">{template.bodies.en}</p>
          </details>
        )}
      </div>
      {canEdit ? (
        <Button asChild variant="outline" size="sm" className="min-h-11 shrink-0 md:min-h-7">
          <Link href={templatePath(template.ref)}>
            Edit<span className="sr-only"> {template.title}</span>
          </Link>
        </Button>
      ) : null}
    </li>
  );
}

/** The template library: standard templates (code, reworded per office) and our own. */
export function TemplateList({ templates, canEdit, timeZone }: { templates: ResolvedTemplate[]; canEdit: boolean; timeZone: string }) {
  const standard = templates.filter((t) => t.standard);
  const ours = templates.filter((t) => !t.standard);
  return (
    <div className="space-y-6">
      <SectionCard title="Standard templates" description={`Written for every office. You can reword them; the standard wording stays one click away. ${STANDARD_TRANSLATION_NOTE}`} flush headingLevel="h2">
        <ul className="divide-y divide-border">
          {standard.map((t) => (
            <TemplateRow key={t.ref} template={t} canEdit={canEdit} timeZone={timeZone} />
          ))}
        </ul>
      </SectionCard>
      <SectionCard title="Our templates" description="Templates written by this office." flush headingLevel="h2">
        {ours.length ? (
          <ul className="divide-y divide-border">
            {ours.map((t) => (
              <TemplateRow key={t.ref} template={t} canEdit={canEdit} timeZone={timeZone} />
            ))}
          </ul>
        ) : (
          <EmptyState variant="plain" size="sm" title="No templates of our own yet" description={canEdit ? "Add one when the standard templates do not fit." : "Staff who manage message templates can add them."} />
        )}
      </SectionCard>
    </div>
  );
}
