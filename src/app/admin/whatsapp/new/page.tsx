import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EmployerWatchBanner } from "@/components/admin/employer-watch/watch-banner";
import { NewBatchForm } from "@/components/admin/whatsapp-batches/new-batch-form";
import { SourcePicker } from "@/components/admin/whatsapp-batches/source-picker";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { ActionError } from "@/lib/actions";
import type { SearchParams } from "@/lib/http";
import { orderCountryOptions } from "@/modules/help-requests/rules";
import { requireStaff, type StaffContext } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";
import { newBatchPageData, pickerOptions } from "@/modules/whatsapp-batches/queries";
import { BATCH_PERMISSIONS, NEW_BATCH_PATH, SOURCE_LABELS, TEMPLATES_PATH, WHATSAPP_PATH, type WhatsappFrom } from "@/modules/whatsapp-batches/rules";
import { fromSearchParams } from "@/modules/whatsapp-batches/schemas";

export const metadata: Metadata = { title: "New WhatsApp batch" };

const BREADCRUMBS = [
  { label: "Command Centre", href: "/admin" },
  { label: "WhatsApp messages", href: WHATSAPP_PATH },
  { label: "New batch" },
];

/** A source the staff member may not see reads as one that does not exist. */
async function loadOrNotFound(ctx: StaffContext, from: WhatsappFrom) {
  try {
    const data = await newBatchPageData(ctx, from);
    if (!data) notFound();
    return data;
  } catch (error) {
    if (error instanceof ActionError && (error.code === "forbidden" || error.code === "not_found")) notFound();
    throw error;
  }
}

/**
 * New batch. Without ?from staff choose who it is for; with ?from (set by the "WhatsApp many" buttons on other
 * pages) the form lists the people of that source.
 */
export default async function NewWhatsappBatchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.whatsapp_batches");
  const ctx = await requireStaff([...BATCH_PERMISSIONS]);
  const sp = await searchParams;
  const from = sp.from ? fromSearchParams(sp) : null;

  if (!from) {
    const [options, countries] = await Promise.all([pickerOptions(ctx), countryOptions()]);
    // The picker forms always send ?from (empty when nothing was chosen): say why the same page came back.
    const tried = sp.from !== undefined;
    return (
      <div className="space-y-6">
        <PageHeader title="New WhatsApp batch" description="Who is this message for? Choose a group of people, then a template." breadcrumbs={BREADCRUMBS} />
        {tried ? (
          <Callout tone="warning" title={sp.from ? "That link does not work" : "Choose who the message is for"}>
            {sp.from ? "Choose the people again below." : "Pick one from a list below, then press Choose people."}
          </Callout>
        ) : null}
        <SourcePicker options={options} countries={orderCountryOptions(countries)} />
      </div>
    );
  }

  const data = await loadOrNotFound(ctx, from);
  const header = (
    <PageHeader
      title="New WhatsApp batch"
      description={
        <>
          {SOURCE_LABELS[data.source.kind]}:{" "}
          {data.source.href ? (
            <Link href={data.source.href} className="underline underline-offset-2">
              {data.source.label}
            </Link>
          ) : (
            data.source.label
          )}
        </>
      }
      breadcrumbs={BREADCRUMBS}
    />
  );

  if (!data.templates.length) {
    return (
      <div className="space-y-6">
        {header}
        <Callout tone="warning" title="No templates to use">
          Every template is archived. Restore one or add your own on the{" "}
          <Link href={TEMPLATES_PATH} className="underline underline-offset-2">
            Templates
          </Link>{" "}
          page.
        </Callout>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {header}
      {data.requirementId ? <EmployerWatchBanner target={{ requirementId: data.requirementId }} /> : null}
      {data.source.capped ? (
        <Callout tone="info" title="Only part of the list">
          This list stops at the first people we found. Narrow the source (for example a filter on the Applicants list) to reach the others.
        </Callout>
      ) : null}
      {data.people.length ? (
        <NewBatchForm data={data} />
      ) : (
        <EmptyState icon={<Users />} title="Nobody to message" description="This source has no people right now." primaryAction={{ label: "Choose other people", href: NEW_BATCH_PATH }} />
      )}
    </div>
  );
}
