import { CheckCircle2, Clock3, Smartphone } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { CopyButton } from "@/components/shared/copy-button";
import { getPaymentForPayer } from "@/modules/upi/service";

import { CARD, PILL_DARK } from "../../refer/_components/styles";
import { UtrForm } from "./utr-form";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Pay by UPI", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** The payer's private payment page: amount, UPI QR and "open UPI app", then the transaction ID; receipt after confirmation. */
export default async function PayPage({ params }: { params: Promise<{ code: string }> }) {
  await requireFeature("payments.upi");
  const { code } = await params;
  const p = await getPaymentForPayer(code.toUpperCase());
  if (!p) notFound();

  return (
    <div className="container-page max-w-2xl space-y-6 py-10 sm:py-14">
      <header className="space-y-2">
        <p className="label-dot">Payment</p>
        <h1 className="font-display text-3xl text-foreground sm:text-4xl">{p.amountLabel}</h1>
        <p className="text-muted-foreground">
          {p.description} · for {p.payerName}
        </p>
      </header>

      {p.status === "confirmed" ? (
        <section className={`${CARD} space-y-3`} data-testid="pay-confirmed">
          <p className="flex items-center gap-2 text-lg font-semibold text-success-strong">
            <CheckCircle2 aria-hidden="true" className="size-6" />
            Payment received. Thank you.
          </p>
          <p className="text-sm text-muted-foreground">Receipt number {p.receiptNumber}</p>
          <a href={`/pay/${p.code}/receipt`} target="_blank" rel="noopener noreferrer" className={PILL_DARK} data-testid="pay-receipt">
            Download receipt
          </a>
        </section>
      ) : p.status === "submitted" ? (
        <section className={`${CARD} space-y-2`} data-testid="pay-submitted">
          <p className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Clock3 aria-hidden="true" className="size-6 text-teal-strong" />
            We are checking your payment
          </p>
          <p className="text-sm text-muted-foreground">Transaction ID {p.utr}. You will get a receipt here once we confirm it, usually within a day.</p>
        </section>
      ) : p.status === "cancelled" ? (
        <section className={`${CARD} space-y-3`}>
          <p className="font-semibold">This payment link was cancelled.</p>
          <WhatsAppButton message={`Hello, my payment link ${p.code} was cancelled. Please help.`} />
        </section>
      ) : (
        <>
          {p.status === "rejected" ? (
            <p className="rounded-2xl bg-danger-soft p-4 text-sm text-danger-strong">
              We could not find your payment{p.rejectedReason ? `: ${p.rejectedReason}` : "."} Please check the transaction ID and send it again, or message us on WhatsApp.
            </p>
          ) : null}
          {p.upi ? (
            <section className={`${CARD} grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center`} data-testid="pay-upi">
              {/* eslint-disable-next-line @next/next/no-img-element -- generated data URL */}
              <img src={p.upi.qrDataUrl} alt={`UPI QR code to pay ${p.amountLabel} to ${p.upi.payee}`} width={220} height={220} className="mx-auto rounded-xl border border-border" />
              <div className="space-y-3">
                <p className="font-semibold text-foreground">Scan with any UPI app</p>
                <p className="text-sm text-muted-foreground">Google Pay, PhonePe, Paytm, BHIM or your bank app. The amount is filled in for you.</p>
                <a href={p.upi.link} className={`${PILL_DARK} sm:hidden`}>
                  <Smartphone aria-hidden="true" />
                  Open UPI app
                </a>
                <div className="flex items-center gap-2 rounded-xl bg-surface-subtle p-3 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    UPI ID: <span className="font-mono font-medium">{p.upi.vpa}</span>
                  </span>
                  <CopyButton value={p.upi.vpa} label="UPI ID" showLabel size="sm" variant="outline" />
                </div>
                <p className="text-xs text-muted-foreground">Paying to: {p.upi.payee}</p>
              </div>
            </section>
          ) : (
            <section className={`${CARD} space-y-3`}>
              <p className="font-semibold">UPI details are not set up yet.</p>
              <p className="text-sm text-muted-foreground">Please message us on WhatsApp and we will tell you how to pay.</p>
              <WhatsAppButton message={`Hello, I want to pay ${p.amountLabel} for ${p.description} (${p.code}).`} />
            </section>
          )}
          <section className={`${CARD} space-y-3`}>
            <h2 className="font-heading text-lg font-semibold text-navy">After paying</h2>
            <UtrForm code={p.code} />
          </section>
        </>
      )}
    </div>
  );
}
