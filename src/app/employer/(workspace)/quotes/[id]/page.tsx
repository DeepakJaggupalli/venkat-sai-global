import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PortalAnswerPanel } from "@/components/quotes/answer-forms";
import { QuoteDocument } from "@/components/quotes/quote-document";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { env } from "@/lib/env";
import { orgCan, requireOrgMember } from "@/modules/identity/authz";
import { getOrgQuote } from "@/modules/quotes/queries";
import { QUOTE_PORTAL_FEATURES, QUOTES_PORTAL_PATH } from "@/modules/quotes/rules";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Quote" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One quote of the member's organisation. Members who manage billing accept or decline it here. */
export default async function EmployerQuotePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireOrgMember("employer", "employer.billing.view");
  await requireFeature(...QUOTE_PORTAL_FEATURES);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const view = await getOrgQuote(ctx, id);
  if (!view) notFound();
  const canAnswer = orgCan(ctx, "employer.billing.manage");
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;

  return (
    <div className="space-y-6">
      <PageHeader title={`Quote ${view.code}`} breadcrumbs={[{ label: "Quotes", href: QUOTES_PORTAL_PATH }, { label: view.code }]} />
      <div className="max-w-3xl space-y-6 rounded-xl border border-border bg-white p-5 sm:p-6">
        <QuoteDocument view={view} timeZone={timeZone} nested />
      </div>
      {view.shownStatus === "sent" ? (
        canAnswer ? (
          <div className="max-w-3xl">
            <PortalAnswerPanel quoteId={view.id} defaultName={ctx.user.displayName} />
          </div>
        ) : (
          <Callout tone="info" title="Ask a colleague who manages billing">
            Only members who manage billing can accept or decline a quote.
          </Callout>
        )
      ) : view.shownStatus === "expired" ? (
        <Callout tone="warning" title="This quote is past its validity date">
          It can no longer be accepted. Message Venkat Sai Global for a current quote.
        </Callout>
      ) : view.shownStatus === "withdrawn" ? (
        <Callout tone="neutral" title="This quote was withdrawn">
          Venkat Sai Global withdrew it, usually because a revised quote replaces it.
        </Callout>
      ) : null}
    </div>
  );
}
