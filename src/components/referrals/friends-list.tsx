import { Users } from "lucide-react";

import { intlLocale } from "@/components/jobs/labels";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import type { Locale } from "@/i18n/config";
import type { TFunction } from "@/i18n/server";
import { formatDate } from "@/lib/format";
import type { WorkerReferralView } from "@/modules/referrals/attribution";
import type { PublicReferralStage } from "@/modules/referrals/schemas";

const STAGE_TONE: Record<PublicReferralStage, Tone> = { received: "info", in_progress: "brand", placed: "success", closed: "neutral" };

/**
 * The friends who counted for a worker's link: first name, a plain stage and the date they applied (never a number,
 * trade, document or reward), with the totals and an empty state. Labels come from the worker-refer catalogue.
 */
export function FriendsList({ view, t, locale }: { view: Pick<WorkerReferralView, "items" | "counts">; t: TFunction; locale: Locale }) {
  const { items, counts } = view;
  return (
    <section aria-labelledby="worker-referral-friends-title" className="space-y-4 rounded-3xl border border-border bg-white p-5 sm:p-6" data-testid="worker-referral-friends">
      <div className="space-y-1">
        <h2 id="worker-referral-friends-title" className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <Users aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
          {t("list.title")}
        </h2>
        {counts.applied > 0 ? (
          <p className="text-sm text-foreground" data-testid="worker-referral-count">
            {t("list.count", { count: counts.applied })}
            {counts.placed > 0 ? ` · ${t("list.placed", { count: counts.placed })}` : ""}
          </p>
        ) : null}
      </div>
      {items.length ? (
        <ul className="divide-y divide-border">
          {items.map((item, i) => (
            <li key={`${item.appliedOn}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-3" data-testid="worker-referral-friend">
              <div className="min-w-0">
                <p className="font-medium text-foreground">{item.firstName}</p>
                <p className="text-sm text-muted-foreground">{t("list.applied", { date: formatDate(item.appliedOn, { timeZone: "UTC", locale: intlLocale(locale) }) })}</p>
              </div>
              <StatusBadge tone={STAGE_TONE[item.stage]} size="sm">
                {t(`stage.${item.stage}`)}
              </StatusBadge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl bg-surface-subtle p-4 text-sm text-muted-foreground" data-testid="worker-referral-empty">
          {t("list.empty")}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t("list.privacy")}</p>
    </section>
  );
}
