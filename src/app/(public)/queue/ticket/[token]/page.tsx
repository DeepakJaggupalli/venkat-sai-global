import { FileCheck2, ListChecks, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { QueueLanguageLinks } from "@/components/walkin-queue/language-links";
import { TicketStatus } from "@/components/walkin-queue/ticket-status";
import type { SearchParams } from "@/lib/http";
import { offerCheckHref } from "@/modules/offer-check/rules";
import { partnerMoneyReportHref } from "@/modules/partner-trust/links";
import { prepGuidePath } from "@/modules/prep-guide/content";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";
import { verifyStaffHref } from "@/modules/staff-check/links";
import { getQueueT, ticketLabels } from "@/modules/walkin-queue/i18n";
import { getTicketView } from "@/modules/walkin-queue/queries";
import { TICKET_POLL_MS } from "@/modules/walkin-queue/rules";
import { TICKET_API_PREFIX, ticketPath } from "@/modules/walkin-queue/tokens";

export const metadata: Metadata = { title: "Your token", robots: { index: false, follow: false }, referrer: "no-referrer" };

const LINK = "flex w-fit min-h-11 items-center gap-2 font-semibold text-teal-strong underline-offset-4 hover:underline";

/**
 * /queue/ticket/<signed ticket link>: the person's own token after the door QR. Number, people before them and, when
 * called, the counter; it updates by itself. Only their own first name and booking code (they typed them). "While you
 * wait" links follow their own switches. Needs ops.walkin_queue only, so a token keeps working if the door QR is
 * switched off during the day.
 */
export default async function QueueTicketPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.walkin_queue");
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const view = await getTicketView(token);
  if (!view) notFound();
  const [{ t, locale }, on] = await Promise.all([getQueueT(sp.lang), enabledFeatures()]);
  const showPrepare = on.has("site.prep_guide") && view.slotKind !== "training";
  const showOfferCheck = on.has("site.offer_check") && view.slotKind !== "training";
  const showReport = on.has("site.staff_check");
  // With sourcing partner trust on, the report form opens with "a sourcing partner or agent asked me for money" chosen.
  const reportHref = on.has("ops.partner_trust") ? partnerMoneyReportHref(locale) : verifyStaffHref(locale, "report");

  return (
    <div lang={locale} className="container-page max-w-xl space-y-6 py-10 sm:py-14">
      <QueueLanguageLinks path={ticketPath(token)} locale={locale} label={t("language")} />
      <header className="space-y-2">
        <p className="label-dot">
          {view.title ? `${view.title} · ` : ""}
          {view.venue}
        </p>
        <h1 className="font-display text-3xl text-foreground">{view.firstName ? t("ticket.hello", { name: view.firstName }) : t("ticket.title")}</h1>
        <p className="text-muted-foreground" data-testid="ticket-booking">
          {view.bookingCode ? t("ticket.booked", { code: view.bookingCode }) : t("ticket.walkin")}
        </p>
      </header>
      <TicketStatus apiPath={`${TICKET_API_PREFIX}${encodeURIComponent(token)}`} initial={view.ticket} labels={ticketLabels(t)} locale={locale} pollMs={TICKET_POLL_MS} />
      {showPrepare || showOfferCheck || showReport ? (
        <section aria-labelledby="while-you-wait" className="space-y-2 rounded-3xl border border-border bg-white p-6" data-testid="while-you-wait">
          <h2 id="while-you-wait" className="font-heading text-lg font-semibold text-foreground">
            {t("ticket.whileYouWait")}
          </h2>
          {showPrepare ? (
            <Link href={prepGuidePath(locale)} className={LINK} data-testid="ticket-prepare">
              <ListChecks aria-hidden="true" className="size-5 shrink-0" />
              {t("ticket.prepare")}
            </Link>
          ) : null}
          {showOfferCheck ? (
            <Link href={offerCheckHref(locale)} className={LINK} data-testid="ticket-offer-check">
              <FileCheck2 aria-hidden="true" className="size-5 shrink-0" />
              {t("ticket.offerCheck")}
            </Link>
          ) : null}
          {showReport ? (
            <Link href={reportHref} className={LINK} data-testid="ticket-report-money">
              <ShieldAlert aria-hidden="true" className="size-5 shrink-0" />
              {t("ticket.reportMoney")}
            </Link>
          ) : null}
        </section>
      ) : null}
      <p className="text-sm font-medium text-foreground">{t("ticket.noFees")}</p>
    </div>
  );
}
