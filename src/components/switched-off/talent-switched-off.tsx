import { PowerOff } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { getT } from "@/i18n/server";

/**
 * People Portal page body while its own switch (Settings, Modules) is off, e.g. Find jobs or Apply. Rendered by the
 * section's layout instead of its pages: no data is read and nothing is changed (en / hi / te).
 */
export async function TalentSwitchedOff() {
  const t = await getT("worker-switched-off");
  return (
    <div role="status" className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning-soft p-4 text-warning-strong sm:p-5" data-testid="talent-switched-off">
      <PowerOff aria-hidden="true" className="mt-1 size-5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-3">
        <h1 className="font-heading text-lg font-semibold">{t("title")}</h1>
        <p className="text-sm">{t("body")}</p>
        <Button asChild variant="outline">
          <Link href="/talent">{t("home")}</Link>
        </Button>
      </div>
    </div>
  );
}
