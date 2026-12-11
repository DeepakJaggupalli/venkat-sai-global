import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { QueueLanguageLinks } from "@/components/walkin-queue/language-links";
import type { SearchParams } from "@/lib/http";
import { formatSlotDate } from "@/modules/bookings/rules";
import { getSetting } from "@/modules/settings";
import { requireFeature } from "@/modules/settings/feature-gate";
import { doorFormLabels, getQueueT } from "@/modules/walkin-queue/i18n";
import { getDoorView } from "@/modules/walkin-queue/queries";
import { clampKeepDays } from "@/modules/walkin-queue/rules";
import { queueLinkPath } from "@/modules/walkin-queue/tokens";

import { DoorForm } from "./door-form";

export const metadata: Metadata = { title: "Take a token", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * /queue/<signed door link>: opened by scanning the poster at the door. First name, mobile number and consent give a
 * token; the person then sees their own ticket. English, Hindi or Telugu (?lang=, else the saved language). A closed
 * queue, a door turned off or another day shows "please ask at the desk"; a forged, ended or replaced link is
 * "page not found".
 */
export default async function QueueDoorPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.walkin_queue", "ops.walkin_queue_self_service");
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const view = await getDoorView(token);
  if (!view) notFound();
  const [{ t, locale }, keepDays] = await Promise.all([getQueueT(sp.lang), getSetting("walkin_queue.keep_days")]);

  return (
    <div lang={locale} className="container-page max-w-xl space-y-6 py-10 sm:py-14">
      <QueueLanguageLinks path={queueLinkPath("door", token)} locale={locale} label={t("language")} />
      <header className="space-y-2">
        <p className="label-dot">{t("door.eyebrow")}</p>
        <h1 className="font-display text-3xl text-foreground">{t("door.title")}</h1>
        <p className="text-muted-foreground">
          {view.title ? `${view.title} · ` : ""}
          {view.venue} · <span lang="en">{formatSlotDate(view.date)}</span>
        </p>
      </header>
      {view.accepting ? (
        <>
          <p className="text-foreground">{t("door.intro")}</p>
          <DoorForm link={token} lang={locale} labels={doorFormLabels(t)} />
          <p className="text-sm text-muted-foreground">
            {t("door.privacy", { days: clampKeepDays(keepDays) })}{" "}
            <Link href="/legal/privacy-policy" className="font-medium text-foreground underline underline-offset-4">
              {t("door.privacyLink")}
            </Link>
          </p>
        </>
      ) : (
        <p className="rounded-2xl bg-surface-subtle p-5 text-lg font-semibold text-foreground" role="status" data-testid="door-closed">
          {t("door.closed")}
        </p>
      )}
    </div>
  );
}
