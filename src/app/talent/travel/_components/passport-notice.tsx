import Link from "next/link";

import { Callout, type CalloutTone } from "@/components/shared/callout";
import type { TFunction } from "@/i18n/server";
import { PASSPORT_SEVA } from "@/modules/travel-documents/sources";

import type { PassportCheck } from "../_lib/passport";

const TONE: Record<Exclude<PassportCheck, "ok">, CalloutTone> = { unknown: "info", expired: "danger", short: "warning" };

/**
 * The passport check under a journey: nothing when the passport is valid for long enough; otherwise what to do, with
 * the Passport Seva link (a service link: six months is what employers usually ask, not a legal rule) or the profile
 * link when no expiry date is known. Server component.
 */
export function PassportNotice({ check, expiry, formatIsoDate, t, testId }: { check: PassportCheck; expiry: string | null; formatIsoDate: (iso: string) => string; t: TFunction; testId: string }) {
  if (check === "ok") return null;
  return (
    <div data-testid={testId} data-check={check}>
      <Callout tone={TONE[check]}>
        {check === "unknown" || !expiry ? (
          <p>
            {t("passport.unknown")}{" "}
            <Link href="/talent/profile#personal">{t("passport.unknownLink")}</Link>
          </p>
        ) : (
          <div className="space-y-1">
            <p>{t(check === "expired" ? "passport.expired" : "passport.short", { date: formatIsoDate(expiry) })}</p>
            <p>
              <a href={PASSPORT_SEVA.url} target="_blank" rel="noopener noreferrer">
                {t("source.renewPassport", { name: PASSPORT_SEVA.label })}
                <span className="sr-only"> {t("link.newTab")}</span>
              </a>
            </p>
          </div>
        )}
      </Callout>
    </div>
  );
}
