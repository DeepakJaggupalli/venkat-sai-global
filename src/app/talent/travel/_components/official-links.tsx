import { ExternalLink, ShieldCheck } from "lucide-react";
import Link from "next/link";

import type { TFunction } from "@/i18n/server";
import { TRAVEL_INFO_LINKS } from "@/modules/travel-documents/sources";

const LINK = "font-medium text-teal-strong underline underline-offset-2";

/**
 * "Good to know before you fly": the official sources behind the checklist (official names stay in English, the
 * words around them are translated), the before-you-fly page while it is switched on, the never-pay line and the
 * date the sources were last checked.
 */
export function OfficialLinks({ t, beforeYouFly, checkedOn }: { t: TFunction; beforeYouFly: boolean; checkedOn: string }) {
  return (
    <section aria-labelledby="travel-info-title" className="space-y-4 rounded-2xl border border-border bg-card p-5" data-testid="travel-official-links">
      <h2 id="travel-info-title" className="font-heading text-lg font-semibold text-foreground">
        {t("info.title")}
      </h2>
      <ul className="space-y-3 text-sm">
        {TRAVEL_INFO_LINKS.map(({ key, source }) => (
          <li key={key} className="space-y-0.5">
            <a href={source.url} target="_blank" rel="noopener noreferrer" className={`${LINK} inline-flex items-center gap-1`}>
              {t(`info.${key}`)}
              <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="sr-only"> {t("link.newTab")}</span>
            </a>
            <p className="text-xs text-muted-foreground">{source.label}</p>
          </li>
        ))}
        {beforeYouFly ? (
          <li>
            <Link href="/before-you-fly" className={LINK}>
              {t("info.beforeYouFly")}
            </Link>
          </li>
        ) : null}
      </ul>
      <p className="flex gap-2 rounded-lg bg-surface-subtle p-3 text-sm text-foreground">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-strong" />
        <span>
          {t("page.neverPay")}{" "}
          <Link href="/safe-recruitment" className={LINK}>
            {t("page.neverPayLink")}
          </Link>
        </span>
      </p>
      <p className="text-xs text-muted-foreground">{t("source.checked", { date: checkedOn })}</p>
    </section>
  );
}
