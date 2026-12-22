import { Combine, GitCompareArrows } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import { logger } from "@/lib/logger";
import { duplicatesForCv, type CvDuplicates } from "@/modules/duplicates/queries";
import { compareHref, DUPLICATE_MERGES_PATH } from "@/modules/duplicates/rules";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { MatchBadges } from "./match-badges";

const LINK = "font-medium text-navy underline underline-offset-4";

/**
 * On a CV's page (candidates.manage, ops.duplicate_cv_card): "Merged into VSG-CV-x" with a link when this CV was
 * merged (and the linked records that stayed with it), or other CVs sharing its phone, email or passport with
 * Compare links. Nothing while the switch is off, when there is nothing to show, or if loading fails.
 */
export async function CvDuplicatesCard({ ctx, cvSubmissionId }: { ctx: StaffContext; cvSubmissionId: string }) {
  if (!staffCan(ctx, "candidates.manage")) return null;
  let data: CvDuplicates | null;
  let historyOn: boolean;
  try {
    const on = await enabledFeatures();
    if (!on.has("ops.duplicate_cv_card")) return null;
    historyOn = on.has("ops.duplicate_finder");
    data = await duplicatesForCv(ctx, cvSubmissionId);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("CV duplicates card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!data) return null;

  if (data.mergedInto) {
    const target = data.mergedInto;
    return (
      <Callout tone="warning" title={`Merged into ${target.code}`}>
        <div className="space-y-2" data-testid="cv-merged-banner">
          <p>
            This CV is hidden from the lists. Use{" "}
            <Link href={`/admin/cv-submissions/${target.id}`} className={LINK}>
              {target.code}
            </Link>{" "}
            instead.
            {target.status === "merged" && target.undoUntil ? (
              <>
                {" "}
                The merge can be undone until <DateText value={target.undoUntil} mode="datetime" />
                {historyOn ? (
                  <>
                    {" "}
                    on the{" "}
                    <Link href={DUPLICATE_MERGES_PATH} className={LINK}>
                      merge history
                    </Link>
                  </>
                ) : null}
                .
              </>
            ) : null}
          </p>
          {data.keptHere.length ? <p>Kept with this CV (they could not move): {data.keptHere.map((k) => `${k.label} (${k.count})`).join(", ")}.</p> : null}
        </div>
      </Callout>
    );
  }

  if (!data.others.length) return null;
  return (
    <SectionCard title="Possible duplicates" icon={<Combine aria-hidden="true" />} description="Other CVs with the same phone number, email or passport.">
      <ul className="space-y-3 text-sm" data-testid="cv-duplicates-card">
        {data.others.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 space-y-1">
              <Link href={`/admin/cv-submissions/${o.id}`} className="block font-medium text-foreground underline-offset-4 hover:underline">
                {o.code} · {o.name}
              </Link>
              <MatchBadges matched={o.matched} />
            </span>
            {historyOn ? (
              <Link href={compareHref(cvSubmissionId, o.id)} className={`inline-flex items-center gap-1.5 ${LINK}`} aria-label={`Compare with ${o.code}`}>
                <GitCompareArrows aria-hidden="true" className="size-4" />
                Compare
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
