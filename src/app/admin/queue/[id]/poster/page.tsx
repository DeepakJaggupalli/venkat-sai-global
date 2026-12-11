import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { toDataURL } from "qrcode";

import { Callout } from "@/components/shared/callout";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { PageHeader } from "@/components/shared/page-header";
import { formatSlotDate } from "@/modules/bookings/rules";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { displayLabels, posterLines } from "@/modules/walkin-queue/i18n";
import { getQueueDesk } from "@/modules/walkin-queue/queries";
import { QUEUE_ADMIN_PATH, QUEUE_PERMISSION } from "@/modules/walkin-queue/schemas";
import { queueLinkUrl } from "@/modules/walkin-queue/tokens";

export const metadata: Metadata = { title: "Door poster" };

/** Only the poster is printed (the Command Centre shell and these controls are hidden on paper). */
const PRINT_CSS = `@media print {
  @page { size: A4; margin: 12mm; }
  body * { visibility: hidden !important; }
  #queue-poster, #queue-poster * { visibility: visible !important; }
  #queue-poster { position: absolute; left: 0; top: 0; width: 100%; border: 0 !important; box-shadow: none !important; }
}`;

/**
 * A4 poster for the door: the QR code of the door link and the instruction in English, Hindi and Telugu. Only while
 * the door QR is on; a new door link means printing it again. The QR ends with the queue's date.
 */
export default async function QueuePosterPage({ params }: { params: Promise<{ id: string }> }) {
  await requireFeature("ops.walkin_queue", "ops.walkin_queue_self_service");
  const ctx = await requireStaff(QUEUE_PERMISSION);
  const desk = await getQueueDesk(ctx, (await params).id);
  if (!desk) notFound();
  const { day } = desk;
  const back = { href: `${QUEUE_ADMIN_PATH}/${day.id}`, label: "Back to the desk" };
  if (day.status !== "open" || !day.doorOpen) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <PageHeader title="Door poster" backLink={back} />
        <Callout tone="info" title="The door QR is off">
          Turn the door QR on at the desk first. The poster only works while it is on.
        </Callout>
      </div>
    );
  }
  const qr = await toDataURL(queueLinkUrl("door", day), { margin: 1, width: 640, errorCorrectionLevel: "M" });
  const noFees = displayLabels();

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <style>{PRINT_CSS}</style>
      <PageHeader title="Door poster" backLink={back} description="Print it on A4 and stick it at the door. It works only on the queue's date and stops when you turn the door QR off or make a new door link." actions={<PrintButton label="Print the poster" />} />
      <section id="queue-poster" className="space-y-6 rounded-2xl border border-border bg-white p-8 text-center" data-testid="queue-poster">
        <p className="font-heading text-sm font-semibold tracking-wide text-muted-foreground uppercase">Venkat Sai Global</p>
        <div className="space-y-1">
          {posterLines().map((l) => (
            <p key={l.locale} lang={l.locale} className="font-display text-3xl text-foreground">
              {l.title}
            </p>
          ))}
        </div>
        {/* Data URL from the server: a plain img keeps the poster printable. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="QR code to take a token on your phone" width={320} height={320} className="mx-auto size-80" />
        <div className="space-y-3">
          {posterLines().map((l) => (
            <div key={l.locale} lang={l.locale}>
              <p className="text-lg font-semibold text-foreground">{l.scan}</p>
              <p className="text-sm text-foreground/80">{l.intro}</p>
            </div>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          {day.venue} · {formatSlotDate(day.date)}
        </p>
        <div className="space-y-1 border-t border-border pt-4 text-sm font-medium text-foreground">
          <p lang="en">{noFees.en.noFees}</p>
          <p lang="hi">{noFees.hi.noFees}</p>
          <p lang="te">{noFees.te.noFees}</p>
        </div>
      </section>
    </div>
  );
}
