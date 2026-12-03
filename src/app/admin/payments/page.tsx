import { QrCode, Wallet } from "lucide-react";
import type { Metadata } from "next";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { ActionButton } from "@/components/admin/action-button";
import { ActionForm } from "@/components/admin/action-form";
import { CopyLinkButton } from "@/components/admin/copy-link-button";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { parsePage, sp, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { formatInr, PAYMENTS_ADMIN_PATH, UPI_PAYMENT_PURPOSES, UPI_PAYMENT_STATUSES, UPI_PURPOSE_LABELS, UPI_STATUS_LABELS, UPI_STATUS_TONE, type UpiPaymentStatus } from "@/modules/upi/content";
import { countPaymentsByStatus, getUpiSettings, isValidVpa, listPayments } from "@/modules/upi/service";

import { cancelPaymentAction, confirmPaymentAction, createPaymentAction, paymentLinkAction, rejectPaymentAction, saveUpiSettingsAction } from "./actions";

export const metadata: Metadata = { title: "UPI payments" };

/**
 * Payments by UPI QR (commercial.payments): links waiting for your confirmation first; confirm after checking the
 * bank app (the receipt is made and the linked fee or resume request is marked paid); create a link; the UPI ID.
 */
export default async function PaymentsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("commercial.payments");
  const params = await searchParams;
  const requested = sp(params, "status");
  const status: UpiPaymentStatus | undefined = requested === "all" ? undefined : ((UPI_PAYMENT_STATUSES as readonly string[]).includes(requested ?? "") ? (requested as UpiPaymentStatus) : "submitted");
  const page = parsePage(params);
  const [result, counts, upi] = await Promise.all([listPayments(ctx, { status, q: sp(params, "q")?.slice(0, 100) }, page), countPaymentsByStatus(), getUpiSettings()]);
  const configured = isValidVpa(upi.vpa);
  const current = requested === "all" ? "all" : (status ?? "submitted");
  const canSettings = staffCan(ctx, "settings.manage");

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="payments.upi" />
      <PageHeader
        title="UPI payments"
        description="Training fees, trade test fees and the resume service, paid by UPI QR. Send the payer a link; they pay in any UPI app and type the transaction ID; you check your bank app and press Confirm. The receipt is made for them. Never for placement fees."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "UPI payments" }]}
      />
      {!configured ? (
        <p className="rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm text-warning-strong" data-testid="upi-not-set">
          Add your UPI ID below first. Until then, payment pages ask people to contact you on WhatsApp.
        </p>
      ) : null}

      <nav aria-label="Payment status" className="-mx-1 overflow-x-auto px-1">
        <ol className="flex min-w-max gap-2">
          {[...UPI_PAYMENT_STATUSES.map((s) => ({ key: s, label: UPI_STATUS_LABELS[s], n: counts[s] })), { key: "all", label: "All", n: Object.values(counts).reduce((a, b) => a + b, 0) }].map((t) => (
            <li key={t.key}>
              <a
                href={`${PAYMENTS_ADMIN_PATH}?status=${t.key}`}
                aria-current={current === t.key ? "page" : undefined}
                className="flex min-w-36 flex-col rounded-xl border border-border bg-card px-4 py-3 shadow-xs transition-colors hover:border-teal/40 aria-[current=page]:border-teal aria-[current=page]:bg-teal-soft"
              >
                <span className="text-xs font-medium text-muted-foreground">{t.label}</span>
                <span className="font-heading text-xl font-semibold text-foreground">{t.n}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>

      {result.items.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="payment-list">
          {result.items.map((p) => (
            <li key={p.id} className="space-y-3 p-4" data-testid="payment-row">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-navy">
                    {p.payerName} · <span className="font-semibold">{formatInr(p.amountMinor, p.currency)}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {UPI_PURPOSE_LABELS[p.purpose]}: {p.description}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[p.payerPhone, p.utr ? `UTR ${p.utr}` : null, p.receiptNumber].filter(Boolean).join(" · ")} · updated <DateText value={p.updatedAt} mode="datetime" />
                  </p>
                </div>
                <StatusBadge size="sm" tone={UPI_STATUS_TONE[p.status]}>
                  {UPI_STATUS_LABELS[p.status]}
                </StatusBadge>
              </div>
              <div className="flex flex-wrap items-start gap-3">
                {p.status === "submitted" ? (
                  <>
                    <ActionButton action={confirmPaymentAction.bind(null, { id: p.id })} variant="default" confirm={{ title: `Confirm ${formatInr(p.amountMinor, p.currency)} from ${p.payerName}?`, description: `Only after you see UTR ${p.utr} in your bank app.`, confirmLabel: "Confirm payment" }} testId="confirm-payment">
                      Confirm payment
                    </ActionButton>
                    <details className="text-sm">
                      <summary className="cursor-pointer text-muted-foreground">Not in the bank?</summary>
                      <div className="mt-2 w-72">
                        <ActionForm action={rejectPaymentAction} hidden={{ id: p.id }} submitLabel="Tell the payer" submitVariant="outline" fields={[{ name: "reason", label: "Reason", placeholder: "e.g. No payment with this transaction ID" }]} />
                      </div>
                    </details>
                  </>
                ) : null}
                {p.status === "requested" || p.status === "rejected" ? (
                  <>
                    <CopyLinkButton action={paymentLinkAction.bind(null, { id: p.id })} label="Copy payment link" whatsappPhone={p.payerPhone} whatsappMessage={`Hello ${p.payerName.split(" ")[0]}, please pay ${formatInr(p.amountMinor, p.currency)} for ${p.description} by UPI here:`} />
                    <ActionButton action={cancelPaymentAction.bind(null, { id: p.id })} confirm={{ title: "Cancel this payment link?", confirmLabel: "Cancel link" }}>
                      Cancel link
                    </ActionButton>
                  </>
                ) : null}
                {p.status === "confirmed" ? (
                  <a href={`/pay/${p.code}/receipt`} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-teal-strong underline-offset-4 hover:underline">
                    Receipt {p.receiptNumber}
                  </a>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Wallet />} title={current === "submitted" ? "Nothing to confirm" : "No payments here"} description="Payments people say they made appear here for you to confirm." />
      )}
      <Pagination pathname={PAYMENTS_ADMIN_PATH} searchParams={params} page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} itemLabel="payments" />

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="New payment link" description="Amount in INR. The person gets a page with your UPI QR code.">
          <ActionForm
            action={createPaymentAction}
            submitLabel="Create link"
            columns={2}
            resetOnSuccess
            testId="create-payment-form"
            fields={[
              { name: "purpose", label: "For", kind: "select", options: UPI_PAYMENT_PURPOSES.map((v) => ({ value: v, label: UPI_PURPOSE_LABELS[v] })), defaultValue: "trade_test_fee" },
              { name: "amount", label: "Amount (INR)", kind: "number", min: 1, step: "0.01" },
              { name: "description", label: "What it is for (shown to the payer)", placeholder: "e.g. 6G trade test, 5 December", wide: true },
              { name: "payerName", label: "Payer name" },
              { name: "payerPhone", label: "WhatsApp number", kind: "tel", optional: true },
              { name: "payerEmail", label: "Email", kind: "email", optional: true },
            ]}
          />
        </SectionCard>
        <SectionCard title={<span className="inline-flex items-center gap-2"><QrCode aria-hidden="true" className="size-4" />Your UPI ID</span>} description="Money goes straight to this UPI ID. Use the business bank account's UPI ID.">
          {canSettings ? (
            <ActionForm
              action={saveUpiSettingsAction}
              submitLabel="Save UPI details"
              testId="upi-settings-form"
              fields={[
                { name: "vpa", label: "UPI ID", defaultValue: upi.vpa, placeholder: "e.g. venkatsai@okaxis" },
                { name: "payee", label: "Name shown in the UPI app", defaultValue: upi.payee },
              ]}
            />
          ) : (
            <p className="text-sm text-muted-foreground">{configured ? `UPI ID: ${upi.vpa}` : "Not set. Ask a Super Admin to add it."}</p>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
