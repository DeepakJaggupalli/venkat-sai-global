import { MessageCircle } from "lucide-react";
import Link from "next/link";

import type { LinkAction } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import type { SearchParams } from "@/lib/http";
import { getStaffContext, staffCan, type StaffContext } from "@/modules/identity/authz";
import { featureOn } from "@/modules/settings/feature-gate";
import { BATCH_PERMISSIONS, newBatchHref, type WhatsappFrom } from "@/modules/whatsapp-batches/rules";
import { cleanCvFilters } from "@/modules/whatsapp-batches/schemas";

/**
 * "WhatsApp many" entry points on other pages (matches, shortlist, bookings, returning workers, Applicants). Each one
 * keeps the edit on the shared page to one line, and shows nothing while the switch is off or without
 * candidates.manage + candidates.view (the page itself checks its own permission).
 */

/** The Applicants list passes its raw search params; only the list's filter keys are kept. */
export type WhatsappManyFrom = Exclude<WhatsappFrom, { kind: "cv_filter" }> | { kind: "cv_filter"; params: SearchParams };

/** The source, or null for an Applicants list without a filter (never "everyone"). */
function toFrom(from: WhatsappManyFrom): WhatsappFrom | null {
  if (from.kind !== "cv_filter") return from;
  const filters = cleanCvFilters(from.params);
  return Object.keys(filters).length ? { kind: "cv_filter", filters } : null;
}

async function allowed(ctx: StaffContext | null): Promise<boolean> {
  return staffCan(ctx, [...BATCH_PERMISSIONS]) && (await featureOn("ops.whatsapp_batches"));
}

/** For headers that take elements (a ReactNode slot). */
export async function WhatsappManyButton({ from, label, className = "min-h-11 md:min-h-7" }: { from: WhatsappManyFrom; label: string; className?: string }) {
  const target = toFrom(from);
  if (!target || !(await allowed(await getStaffContext()))) return null;
  return (
    <Button asChild variant="outline" size="sm" className={className}>
      <Link href={newBatchHref(target)} data-testid="whatsapp-many">
        <MessageCircle aria-hidden="true" />
        {label}
      </Link>
    </Button>
  );
}

/** For PageHeader action arrays: [] when the button must not show. */
export async function whatsappManyAction(ctx: StaffContext, from: WhatsappManyFrom, label: string): Promise<LinkAction[]> {
  const target = toFrom(from);
  if (!target || !(await allowed(ctx))) return [];
  return [{ label, href: newBatchHref(target), icon: <MessageCircle />, variant: "outline" }];
}
