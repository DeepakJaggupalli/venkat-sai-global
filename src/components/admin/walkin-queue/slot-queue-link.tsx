import { ListOrdered } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";
import { openQueuesOn } from "@/modules/walkin-queue/queries";
import { queueDateWindow } from "@/modules/walkin-queue/rules";
import { QUEUE_ADMIN_PATH, QUEUE_PERMISSION } from "@/modules/walkin-queue/schemas";

/**
 * "Token queue" button on a booking date's page: opens the open queue of that date, or starts one with the date and
 * place filled in. Only for dates from today on (within the window a queue can be opened) that are not cancelled;
 * renders nothing while ops.walkin_queue is off or without recruitment.assessments.
 */
export async function SlotQueueLink({ slotId, date, cancelled }: { slotId: string; date: string; cancelled: boolean }) {
  if (cancelled) return null;
  const window = queueDateWindow();
  if (date < window.min || date > window.max) return null;
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, QUEUE_PERMISSION) || !(await featureOn("ops.walkin_queue"))) return null;
  const [queue] = await openQueuesOn(ctx, date);
  return (
    <Button asChild variant="outline" className="min-h-11">
      <Link href={queue ? `${QUEUE_ADMIN_PATH}/${queue.id}` : `${QUEUE_ADMIN_PATH}/new?slot=${slotId}`} data-testid="slot-queue-link">
        <ListOrdered aria-hidden="true" />
        {queue ? "Token queue" : "Start token queue"}
      </Link>
    </Button>
  );
}
