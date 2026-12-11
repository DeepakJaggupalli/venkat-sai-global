import { LockKeyhole, ShieldCheck } from "lucide-react";

import type { TFunction } from "@/i18n/server";

/**
 * "Only our team sees your documents" and "We never charge candidates" with the safe-recruitment link, on every
 * worker-facing document page: the request view and the "link does not work" page (when a fake agent might offer a
 * new link for money).
 */
export function DocumentsTrustNote({ t }: { t: TFunction }) {
  return (
    <div className="space-y-2 text-sm" data-testid="document-request-trust">
      <p className="flex items-start gap-2 text-foreground">
        <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-strong" />
        {t("page.onlyTeam")}
      </p>
      <p className="flex items-start gap-2 font-medium text-foreground">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-strong" />
        <span>
          {t("page.noFees")}{" "}
          <a href="/safe-recruitment" className="font-medium text-teal-strong underline underline-offset-4">
            {t("page.safeLink")}
          </a>
        </span>
      </p>
    </div>
  );
}
