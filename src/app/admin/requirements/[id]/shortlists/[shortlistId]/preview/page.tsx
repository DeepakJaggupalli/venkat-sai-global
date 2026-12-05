import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ShortlistView } from "@/components/employer-shortlists/shortlist-view";
import { PortalBreadcrumb } from "@/components/layout/portal-breadcrumb";
import { Callout } from "@/components/shared/callout";
import { DETAIL_LEVEL_PHRASES, DETAIL_LEVEL_VALUES, MANAGE_PERMISSIONS, SHORTLIST_FEATURE, VIEW_PERMISSIONS } from "@/modules/employer-shortlists/constants";
import { loadShortlistView } from "@/modules/employer-shortlists/view";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

type Params = Promise<{ id: string; shortlistId: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const metadata: Metadata = { title: "Shortlist preview" };

const asLevel = (value: unknown) => DETAIL_LEVEL_VALUES.find((l) => l === value);

/**
 * The shortlist exactly as the employer sees it (answers disabled). ?level=initials|full previews a detail level before
 * sharing; full only while the employer is trusted. People whose agreement is not confirmed are left out, as for the employer.
 */
export default async function ShortlistPreviewPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const ctx = await requireStaff([...VIEW_PERMISSIONS]);
  await requireFeature(SHORTLIST_FEATURE);
  const { id, shortlistId } = await params;
  if (!UUID.test(id) || !UUID.test(shortlistId)) notFound();
  const level = asLevel((await searchParams).level);
  const view = await loadShortlistView(shortlistId, { level });
  if (!view || view.requirement.id !== id) notFound();

  const base = `/admin/requirements/${id}/shortlists/${shortlistId}`;
  const canDownload = staffCan(ctx, [...MANAGE_PERMISSIONS]);
  const other = view.level === "full" ? "initials" : view.trust.trusted ? "full" : null;

  return (
    <div className="space-y-6">
      <PortalBreadcrumb
        items={[
          { label: "Requirements", href: "/admin/requirements" },
          { label: view.requirement.code, href: `/admin/requirements/${id}` },
          { label: view.shortlist.code, href: base },
          { label: "Preview" },
        ]}
      />
      <Callout tone="info" title="Preview: this is what the employer sees" action={{ label: "Back to the shortlist", href: base }}>
        Showing {DETAIL_LEVEL_PHRASES[view.level]}. The answer form is switched off here. People whose agreement is not confirmed are not shown.
        {other ? (
          <>
            {" "}
            <Link href={`${base}/preview?level=${other}`} className="text-teal-strong underline underline-offset-4">
              See it with {DETAIL_LEVEL_PHRASES[other]}
            </Link>
          </>
        ) : null}
      </Callout>
      <div className="rounded-3xl border border-border bg-background" data-testid="shortlist-preview">
        <ShortlistView view={view} mode="preview" pdfHref={(n) => (canDownload ? `${base}/pack/${n}?level=${view.level}` : null)} />
      </div>
    </div>
  );
}
