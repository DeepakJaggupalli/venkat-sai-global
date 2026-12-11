import type { Metadata } from "next";
import Link from "next/link";

import { ActionForm } from "@/components/admin/action-form";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { formatDate } from "@/lib/format";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { countOpenOfferChecks, offerCheckAdminView } from "@/modules/offer-check/queries";
import { OFFER_CHECK_PATH, OFFER_CHECK_QUEUE_HREF, OFFER_KEEP_DAYS, OFFER_RATE_OLD_DAYS, rateInputValue } from "@/modules/offer-check/rules";
import { featureOn } from "@/modules/settings/feature-gate";

import { saveOfferCheckKeepDaysAction } from "./actions";
import { RatesForm } from "./_components/rates-form";

export const metadata: Metadata = { title: "Offer checker" };

/**
 * Offer checker (settings.view): the exchange rates the public take-home converter uses, how long closed offer checks
 * keep the worker's contact details, and the open checks on the support desk (support.view). Works while the switch
 * is off, so the owner can prepare the rates before launch. Changes need settings.manage.
 */
export default async function OfferCheckAdminPage() {
  const ctx = await requireStaff("settings.view");
  const [view, openChecks, publicOn] = await Promise.all([offerCheckAdminView(ctx), countOpenOfferChecks(ctx), featureOn("site.offer_check")]);
  const canManage = staffCan(ctx, "settings.manage");
  const rows = view.rates.map((r) => ({
    currency: r.currency,
    value: r.rateE4 === null ? "" : rateInputValue(r.rateE4),
    setOn: r.setAt ? formatDate(r.setAt, { timeZone: "Asia/Kolkata" }) : null,
    old: r.old,
  }));

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="site.offer_check" />
      <PageHeader
        title="Offer checker"
        description="Workers check a Gulf job offer on the public page before they sign: what the offer should state, warning signs and their monthly take-home pay. Their answers stay on their phone unless they send them to us; sent checks arrive on the support desk."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Settings", href: "/admin/settings" }, { label: "Offer checker" }]}
        // The public page is a 404 while the switch is off.
        actions={publicOn ? [{ label: "Open the public page", href: OFFER_CHECK_PATH, variant: "outline" as const, external: true }] : []}
      />

      <SectionCard
        title="Exchange rates"
        description={`Rupees for one unit of each currency, typed by you from a source you trust (never fetched). The take-home calculator shows only the currencies with a rate, always with the date you set it, and a note once a rate is more than ${OFFER_RATE_OLD_DAYS} days old. With no rate at all, the calculator is hidden. Amounts are rounded to the nearest 100 rupees and shown as "about".`}
      >
        <RatesForm rows={rows} canManage={canManage} />
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Keep period" description="Counted from when an offer check is resolved or closed. Then the worker's name, phone, email and their own text are cleared every day. Staff replies, notes and the reference stay.">
          {canManage ? (
            <ActionForm
              action={saveOfferCheckKeepDaysAction}
              fields={[
                {
                  name: "keepDays",
                  label: "Days to keep contact details after closing",
                  kind: "number",
                  required: true,
                  min: OFFER_KEEP_DAYS.min,
                  max: OFFER_KEEP_DAYS.max,
                  defaultValue: view.keepDays,
                  hint: `From ${OFFER_KEEP_DAYS.min} to ${OFFER_KEEP_DAYS.max} days.`,
                },
              ]}
              submitLabel="Save keep period"
              testId="offer-keep-days-form"
            />
          ) : (
            <p className="text-base text-foreground" data-testid="offer-keep-days">
              {view.keepDays} days
            </p>
          )}
        </SectionCard>

        {openChecks !== null ? (
          <SectionCard title="Offer checks sent to us" description="They arrive on the support desk with the category Offer letter check. Checks with a serious red flag (money asked, costs on the worker, passport kept, visit visa) come in as high priority.">
            <p className="font-heading text-3xl font-semibold text-foreground" data-testid="open-offer-checks">
              {openChecks}
            </p>
            <p className="text-sm text-muted-foreground">open {openChecks === 1 ? "check" : "checks"}</p>
            <Link href={OFFER_CHECK_QUEUE_HREF} className="mt-3 inline-block text-sm font-semibold text-teal-strong underline underline-offset-4">
              Open the offer checks on the support desk
            </Link>
          </SectionCard>
        ) : null}
      </div>
    </div>
  );
}
