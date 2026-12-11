import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { QueueDisplay } from "@/components/walkin-queue/queue-display";
import { requireFeature } from "@/modules/settings/feature-gate";
import { displayLabels } from "@/modules/walkin-queue/i18n";
import { getDisplayView } from "@/modules/walkin-queue/queries";
import { DISPLAY_POLL_MS } from "@/modules/walkin-queue/rules";
import { DISPLAY_API_PREFIX } from "@/modules/walkin-queue/tokens";

export const metadata: Metadata = { title: "Waiting-room screen", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * /queue-display/<signed display link>: the waiting-room TV. Outside the public layout (no header, footer or chat
 * button), so the whole screen is the queue. Token numbers and counters only, in English, Hindi and Telugu. A forged,
 * ended or replaced link is "page not found".
 */
export default async function QueueDisplayPage({ params }: { params: Promise<{ token: string }> }) {
  await requireFeature("ops.walkin_queue");
  const { token } = await params;
  const view = await getDisplayView(token);
  if (!view) notFound();
  return (
    <main id="main-content" tabIndex={-1} className="min-h-dvh bg-white focus:outline-none">
      <QueueDisplay apiPath={`${DISPLAY_API_PREFIX}${encodeURIComponent(token)}`} initial={view} labels={displayLabels()} pollMs={DISPLAY_POLL_MS} />
    </main>
  );
}
