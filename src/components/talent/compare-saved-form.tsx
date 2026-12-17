import { Scale } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { Locale } from "@/i18n/config";
import type { SessionUser } from "@/modules/identity/session";
import { getWorkerCompareT } from "@/modules/offer-compare/i18n";
import { listSavedJobsForCompare } from "@/modules/offer-compare/queries";
import { featureOn } from "@/modules/settings/feature-gate";

export const COMPARE_SAVED_PATH = "/talent/saved/compare";

const SELECT =
  "h-11 w-full rounded-md border border-input bg-white px-3 text-sm shadow-xs focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * "Compare two saved jobs" on /talent/saved (talent.compare_saved_jobs): two labelled selects of the user's own open
 * saved jobs and a plain GET form to the compare page, so it works without client JavaScript. Renders nothing while
 * the switch is off or with fewer than two open saved jobs (the page then looks exactly as before).
 */
export async function CompareSavedJobsForm({ user, locale }: { user: SessionUser; locale: Locale }) {
  if (!(await featureOn("talent.compare_saved_jobs"))) return null;
  const choices = await listSavedJobsForCompare(user);
  if (choices.length < 2) return null;
  const { t } = await getWorkerCompareT(locale);
  const options = choices.map((job) => (
    <option key={job.slug} value={job.slug}>
      {`${job.title} (${job.code})`}
    </option>
  ));

  return (
    <form action={COMPARE_SAVED_PATH} method="get" aria-labelledby="compare-saved-title" className="space-y-3 rounded-xl border bg-card p-4 shadow-xs" data-testid="compare-saved-form">
      <div className="space-y-1">
        <h2 id="compare-saved-title" className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Scale aria-hidden="true" className="size-4 text-teal-strong" />
          {t("saved.formTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("saved.formHint")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="grid gap-1.5 text-sm font-medium">
          {t("saved.first")}
          <select name="a" defaultValue={choices[0].slug} className={SELECT}>
            {options}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          {t("saved.second")}
          <select name="b" defaultValue={choices[1].slug} className={SELECT}>
            {options}
          </select>
        </label>
        <Button type="submit">{t("saved.submit")}</Button>
      </div>
    </form>
  );
}
