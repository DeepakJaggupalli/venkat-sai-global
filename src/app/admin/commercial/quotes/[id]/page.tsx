import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { NavigateActionButton } from "@/components/admin/quotes/navigate-action-button";
import { QuoteFollowUp } from "@/components/admin/quotes/quote-follow-up";
import { QuoteForm } from "@/components/admin/quotes/quote-form";
import { QuoteLinkPanel } from "@/components/admin/quotes/quote-link-panel";
import { QuoteDocument } from "@/components/quotes/quote-document";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { env } from "@/lib/env";
import { fromMinorUnits } from "@/lib/format";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { deleteDraftQuoteAction, reviseQuoteAction, withdrawQuoteAction } from "@/modules/quotes/actions";
import { getQuoteDetail, quoteConfig } from "@/modules/quotes/queries";
import { QUOTE_AGREEMENT_FEATURE, QUOTE_INVOICE_FEATURE, QUOTE_STATUS_LABELS, QUOTE_STATUS_TONE, QUOTES_ADMIN_PATH, QUOTES_FEATURE, quoteAdminPath } from "@/modules/quotes/rules";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { currencyOptions } from "@/modules/taxonomy/queries";

import { COMMERCIAL_CRUMB } from "../../_lib/nav";

export const metadata: Metadata = { title: "Quote" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const linkClass = "font-medium text-teal-strong underline underline-offset-4";

/** One quote: edit while draft, send and share, withdraw or revise, and after acceptance the agreement and invoice. */
export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff("commercial.view");
  await requireFeature(QUOTES_FEATURE);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const detail = await getQuoteDetail(staff, id);
  if (!detail) notFound();
  const { row, view } = detail;
  const canWrite = staffCan(staff, "commercial.invoices");
  const [config, linksOn, agreementsOn, invoicesOn, currencies] = await Promise.all([
    quoteConfig(),
    featureOn("commercial.quote_links"),
    featureOn(QUOTE_AGREEMENT_FEATURE),
    featureOn(QUOTE_INVOICE_FEATURE),
    canWrite && row.status === "draft" ? currencyOptions() : Promise.resolve([]),
  ]);
  const timeZone = staff.user.timezone ?? env().DEFAULT_TIMEZONE;
  const canRevise = canWrite && (row.status === "sent" || row.status === "declined" || row.status === "withdrawn");

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Quote ${row.code}`}
        description={
          <>
            For requirement{" "}
            <Link href={`/admin/requirements/${view.requirement.id}`} className={linkClass}>
              {view.requirement.code}: {view.requirement.title}
            </Link>
            {view.organizationName ? ` · ${view.organizationName}` : ""}
          </>
        }
        breadcrumbs={[COMMERCIAL_CRUMB, { label: "Quotes", href: QUOTES_ADMIN_PATH }, { label: row.code }]}
        status={
          <StatusBadge tone={QUOTE_STATUS_TONE[view.shownStatus]} srPrefix="Quote status:">
            {QUOTE_STATUS_LABELS[view.shownStatus]}
          </StatusBadge>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          {row.status === "draft" && canWrite ? (
            <SectionCard title="Edit draft" description="The employer sees nothing until you send it.">
              <QuoteForm
                quoteId={row.id}
                currencies={currencies}
                defaults={{
                  title: row.title,
                  currency: row.currency,
                  validUntil: row.validUntil,
                  paymentTermsDays: row.paymentTermsDays,
                  advancePercent: row.advanceBasisPoints !== null ? row.advanceBasisPoints / 100 : null,
                  replacementDays: row.replacementDays,
                  recipientName: row.recipientName,
                  recipientEmail: row.recipientEmail,
                  terms: row.terms,
                  taxNote: row.taxNote,
                  internalNote: row.internalNote,
                  lines: view.lines.map((l) => ({
                    key: l.id,
                    kind: l.kind,
                    label: l.label,
                    workers: l.workers !== null ? String(l.workers) : "",
                    unitAmount: String(fromMinorUnits(l.unitAmountMinor, row.currency)),
                    requirementLineId: l.requirementLineId,
                  })),
                }}
              />
            </SectionCard>
          ) : null}
          <SectionCard title="What the employer sees">
            <QuoteDocument view={view} timeZone={timeZone} nested />
          </SectionCard>
        </div>

        <aside className="space-y-6" aria-label="Quote actions">
          <SectionCard title="Send and share">
            <QuoteLinkPanel detail={detail} linkDays={config.linkDays} canWrite={canWrite} linksOn={linksOn} timeZone={timeZone} />
          </SectionCard>

          {row.status === "accepted" && (agreementsOn || invoicesOn) ? (
            <SectionCard title="After acceptance" description="Nothing is made by itself: one click each.">
              <QuoteFollowUp ctx={staff} detail={detail} agreementsOn={agreementsOn} invoicesOn={invoicesOn} />
            </SectionCard>
          ) : null}

          <SectionCard title="Details">
            <div className="space-y-4">
              <KeyValueList
                dense
                items={[
                  { label: "Made by", value: detail.people.createdBy },
                  { label: "Internal note", value: row.internalNote },
                  ...(detail.replaces ? [{ label: "Replaces", value: <Link href={quoteAdminPath(detail.replaces.id)} className={linkClass}>{detail.replaces.code}</Link> }] : []),
                  ...(detail.revisions.length
                    ? [
                        {
                          label: "Revised as",
                          value: (
                            <span className="flex flex-wrap gap-x-3">
                              {detail.revisions.map((r) => (
                                <Link key={r.id} href={quoteAdminPath(r.id)} className={linkClass}>
                                  {r.code} ({QUOTE_STATUS_LABELS[r.status].toLowerCase()})
                                </Link>
                              ))}
                            </span>
                          ),
                        },
                      ]
                    : []),
                  ...(row.status === "withdrawn" ? [{ label: "Withdrawn by", value: detail.people.withdrawnBy }] : []),
                  ...(row.acceptedEmail ? [{ label: "Accepted with email", value: row.acceptedEmail }] : []),
                ]}
              />
              {canWrite ? (
                <div className="flex flex-wrap gap-2">
                  {row.status === "sent" ? (
                    <ActionDialog title="Withdraw this quote?" description="The employer can no longer accept it; the link says it was withdrawn." trigger={<Button size="sm" variant="outline">Withdraw</Button>}>
                      <ActionForm action={withdrawQuoteAction} hidden={{ id: row.id }} fields={[{ name: "reason", label: "Reason (staff only)", kind: "textarea", rows: 2, optional: true }]} submitLabel="Withdraw quote" submitVariant="destructive" />
                    </ActionDialog>
                  ) : null}
                  {canRevise ? (
                    <NavigateActionButton
                      action={reviseQuoteAction.bind(null, { id: row.id })}
                      href={quoteAdminPath("{id}")}
                      confirm={{ title: "Make a revised quote?", description: "A new draft is made from this quote, valid from today. Sending it withdraws this quote if it is still waiting.", confirmLabel: "Make revised draft" }}
                    >
                      Revise
                    </NavigateActionButton>
                  ) : null}
                  {row.status === "draft" ? (
                    <NavigateActionButton
                      action={deleteDraftQuoteAction.bind(null, { id: row.id })}
                      href={QUOTES_ADMIN_PATH}
                      variant="ghost"
                      confirm={{ title: "Delete this draft?", description: "The draft and its lines are deleted. Quotes that were sent are never deleted.", confirmLabel: "Delete draft", destructive: true }}
                    >
                      Delete draft
                    </NavigateActionButton>
                  ) : null}
                </div>
              ) : null}
            </div>
          </SectionCard>
        </aside>
      </div>
    </div>
  );
}
