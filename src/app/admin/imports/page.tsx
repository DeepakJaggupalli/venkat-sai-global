import { FileUp, Users } from "lucide-react";
import type { Metadata } from "next";

import { ImportHistory } from "@/components/admin/imports/import-history";
import { ImportWizard } from "@/components/admin/imports/import-wizard";
import { EmptyState } from "@/components/shared/empty-state";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { parsePage, sp, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { IMPORT_CENTRE_PATH, IMPORT_KIND_FEATURE, IMPORT_KIND_HINTS, IMPORT_KIND_LABELS, IMPORT_MAX_BYTES } from "@/modules/imports/fields";
import { listImportBatches, permittedImportKinds, undoOpenUntil } from "@/modules/imports/queries";
import { importPageKindSchema } from "@/modules/imports/schemas";
import { CV_IMPORT_PATH } from "@/modules/operations/cv-import-schemas";
import { getSettings } from "@/modules/settings";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

import { staffTimeZone } from "../pipeline/_shared/server";

export const metadata: Metadata = { title: "Import centre" };

/**
 * /admin/imports — Import centre (admin.import_centre): employers and contacts (leads.manage, imports.leads) and
 * requirements (requirements.manage, imports.requirements) from Excel, with a preview, duplicate check and the rows
 * to fix, then the history with Undo (imports.undo). The CV import keeps its own page (card below).
 */
export default async function ImportCentrePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff(["leads.manage", "requirements.manage"], "any");
  await requireFeature("admin.import_centre");
  const raw = await searchParams;
  const on = await enabledFeatures();
  const kinds = permittedImportKinds(ctx).filter((k) => on.has(IMPORT_KIND_FEATURE[k]));
  const requested = importPageKindSchema.parse(sp(raw, "kind"));
  const kind = requested && kinds.includes(requested) ? requested : kinds[0];
  const page = parsePage(raw, { defaultSize: 20, maxSize: 100 });
  const [history, settings] = await Promise.all([listImportBatches(kinds, page), getSettings(["imports.max_rows", "imports.undo_hours"])]);
  const showCvImport = on.has("ops.cv_import") && staffCan(ctx, "candidates.manage");
  const tz = staffTimeZone(ctx);
  const now = new Date();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Import centre"
        description="Add the employers, contacts and requirements you already keep in Excel. Check every row before anything is added; nobody gets a message."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Import centre" }]}
      />

      {kind ? (
        <>
          {kinds.length > 1 ? <LinkTabs label="What to import" items={kinds.map((k) => ({ href: `${IMPORT_CENTRE_PATH}?kind=${k}`, label: IMPORT_KIND_LABELS[k] }))} activeHref={`${IMPORT_CENTRE_PATH}?kind=${kind}`} /> : null}
          <div className="max-w-5xl">
            <ImportWizard
              key={kind}
              kind={kind}
              kindLabel={IMPORT_KIND_LABELS[kind]}
              hint={IMPORT_KIND_HINTS[kind]}
              maxBytes={IMPORT_MAX_BYTES}
              maxRows={settings["imports.max_rows"]}
              firstColumn={kind === "leads" ? "Company and contact" : "Company and role"}
            />
          </div>
        </>
      ) : (
        <EmptyState icon={<FileUp aria-hidden="true" />} title="No imports are open to you" description="Employer and requirement imports are switched off, or your role cannot add leads or requirements." />
      )}

      {showCvImport ? (
        <SectionCard
          icon={<Users aria-hidden="true" />}
          title="Workers' CVs"
          description="CVs have their own import with the consent check: it adds them to Applicants and CVs."
          action={{ label: "Import CVs", href: CV_IMPORT_PATH, variant: "outline" }}
        />
      ) : null}

      <section aria-labelledby="import-history" className="space-y-3">
        <h2 id="import-history" className="font-heading text-lg font-semibold text-foreground">
          Import history
        </h2>
        <p className="text-sm text-muted-foreground">
          {on.has("imports.undo")
            ? `An import can be undone for ${settings["imports.undo_hours"]} ${settings["imports.undo_hours"] === 1 ? "hour" : "hours"}. Records someone has changed since are kept.`
            : "Imports you can see, newest first."}
        </p>
        <ImportHistory result={history} searchParams={raw} timeZone={tz} canUndo={on.has("imports.undo")} undoUntil={(b) => undoOpenUntil(b.createdAt, settings["imports.undo_hours"])} now={now} />
      </section>
    </div>
  );
}
