import type { Metadata } from "next";

import { DayForm } from "@/components/admin/walkin-queue/day-form";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { sp as pick, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { slotPrefill } from "@/modules/walkin-queue/queries";
import { queueDateWindow } from "@/modules/walkin-queue/rules";
import { QUEUE_ADMIN_PATH, QUEUE_PERMISSION } from "@/modules/walkin-queue/schemas";

export const metadata: Metadata = { title: "Start a token queue" };

/** Open a queue for a date and place. From a booking date's page (?slot=<id>) the date and place are filled in. */
export default async function NewQueuePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.walkin_queue");
  const ctx = await requireStaff(QUEUE_PERMISSION);
  const window = queueDateWindow();
  const prefill = await slotPrefill(ctx, pick(await searchParams, "slot"));
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <PageHeader title="Start a token queue" backLink={{ href: QUEUE_ADMIN_PATH, label: "Token queue" }} description="One queue per date and place. People get numbers from 1 in the order they come; every interview or test of that date can use it." />
      <SectionCard title="Queue details" headingLevel="h2">
        <DayForm mode="new" defaults={{ date: prefill?.date ?? window.min, venue: prefill?.venue ?? "", title: "" }} minDate={window.min} maxDate={window.max} />
      </SectionCard>
    </div>
  );
}
