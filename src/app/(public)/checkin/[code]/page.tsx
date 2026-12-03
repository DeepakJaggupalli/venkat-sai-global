import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { getPublicCheckin } from "@/modules/checkins/service";

import { CheckinForm } from "./checkin-form";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Check-in", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** A worker's private safety check-in (link sent on WhatsApp 7 and 30 days after travel). */
export default async function CheckinPage({ params }: { params: Promise<{ code: string }> }) {
  await requireFeature("ops.worker_checkins");
  const { code } = await params;
  const c = await getPublicCheckin(code.toUpperCase());
  if (!c) notFound();
  return (
    <div className="container-page max-w-xl space-y-6 py-10 sm:py-14">
      <header className="space-y-2">
        <p className="label-dot">Venkat Sai check-in</p>
        <h1 className="font-display text-3xl text-foreground">Hello {c.firstName}</h1>
        <p className="text-muted-foreground">It has been about {c.dayMark} days since you travelled. Please answer three quick questions so we know you are safe.{c.answered ? " You already answered; you can send new answers." : ""}</p>
      </header>
      <CheckinForm code={c.code} />
    </div>
  );
}
