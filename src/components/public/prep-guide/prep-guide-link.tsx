import { ListChecks } from "lucide-react";
import Link from "next/link";

import type { BookingSlotKind } from "@/db/schema/bookings";
import { cn } from "@/lib/utils";
import { PREP_GUIDE_PATH } from "@/modules/prep-guide/content";
import { featureOn } from "@/modules/settings/feature-gate";

const TEXT_LINK = "flex w-fit min-h-11 items-center gap-2 font-semibold text-teal-strong underline-offset-4 hover:underline";

/**
 * Link to the interview and trade test guide from other pages (English, like the pages it sits on; /prepare itself
 * follows the visitor's saved language). `link`: on /book, the booking confirmation and the entry pass. `box`: the
 * trade page aside. Hidden for training dates (`kind`) and while site.prep_guide is off. It takes only the date's kind,
 * so no booking code or personal data ends up in the URL.
 */
export async function PrepGuideLink({ kind, variant = "link", className }: { kind?: BookingSlotKind; variant?: "link" | "box"; className?: string }) {
  if (kind === "training" || !(await featureOn("site.prep_guide"))) return null;
  if (variant === "box") {
    return (
      <section aria-labelledby="prep-guide-heading" className={cn("rounded-3xl border border-border bg-white p-6", className)} data-testid="prep-guide-box">
        {/* The heading wraps in the narrow aside: the icon keeps its size and sits on the first line. */}
        <h2 id="prep-guide-heading" className="flex items-start gap-2 font-heading text-lg font-semibold text-navy">
          <ListChecks aria-hidden="true" className="mt-1 size-5 shrink-0 text-teal-strong" />
          Getting ready for the interview and trade test
        </h2>
        <p className="mt-2 text-sm text-foreground/80">What to bring, what employers check, safety basics and how to answer honestly. Free, no sign-up.</p>
        <Link href={PREP_GUIDE_PATH} className={cn(TEXT_LINK, "mt-2")}>
          Read the guide
        </Link>
      </section>
    );
  }
  return (
    <Link href={PREP_GUIDE_PATH} className={cn(TEXT_LINK, className)} data-testid="prep-guide-link">
      <ListChecks aria-hidden="true" className="size-5 shrink-0" />
      How the interview and trade test work, and what to bring
    </Link>
  );
}
