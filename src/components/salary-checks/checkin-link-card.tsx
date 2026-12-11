import { Wallet } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import type { Locale } from "@/i18n/config";
import { logger } from "@/lib/logger";
import { salaryTranslator } from "@/modules/salary-checks/i18n";
import { salaryLinkDue } from "@/modules/salary-checks/queries";
import { monthLabel, salaryLinkPath } from "@/modules/salary-checks/rules";

/**
 * "Your salary for <month>" on the worker's private check-in page, linking to the salary question while a month is
 * waiting for an answer. Nothing while switched off, when nothing waits, or if loading fails.
 */
export async function SalaryCheckLinkCard({ code, locale }: { code: string; locale: Locale }) {
  let due: { month: string } | null;
  try {
    due = await salaryLinkDue(code);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Salary check link card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!due) return null;
  const t = salaryTranslator(locale);
  const month = monthLabel(due.month, locale);
  return (
    <section aria-labelledby="salary-link-title" className="space-y-3 rounded-3xl border border-border bg-white p-5" data-testid="salary-link-card">
      <h2 id="salary-link-title" className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <Wallet aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
        {t("link.title", { month })}
      </h2>
      <p className="text-sm text-muted-foreground">{t("link.text")}</p>
      <Link
        href={salaryLinkPath(code, locale)}
        className="inline-flex min-h-12 items-center justify-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {t("link.button")}
      </Link>
    </section>
  );
}
