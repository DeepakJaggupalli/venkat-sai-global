import { ExternalLink, Phone, ShieldPlus } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { SectionCard } from "@/components/shared/section-card";
import { getT } from "@/i18n/server";
import { logger } from "@/lib/logger";
import { BEFORE_YOU_FLY_SOURCES } from "@/modules/seo-landing/content/before-you-fly";
import { featureOff } from "@/modules/settings/feature-gate";
import { getWorkerWelfare, type WorkerWelfareItem } from "@/modules/worker-welfare/queries";
import { daysBetween, helplineHref, WELFARE_CARD_FEATURE } from "@/modules/worker-welfare/rules";

const LINK = "inline-flex items-center gap-1 font-medium text-teal-strong underline underline-offset-2";

/**
 * "My insurance and PDOT" on the People Portal travel page (en/hi/te): for each of the worker's journeys, the policy
 * kind, the number masked to its last 4 characters, the insurer, the insurer's helpline (tap to call, write or open),
 * the cover dates and the PDOT date, then the official PBBY and MADAD pages. `cvs` and `mobilisations` MUST come from
 * getTravelOverview (already scoped to the signed-in worker). Nothing while the switch is off, when nothing is
 * recorded, or if loading fails (the rest of the page still shows). Staff notes are never loaded.
 */
export async function WorkerWelfareCard({
  cvs,
  mobilisations,
  today,
  formatIsoDate,
}: {
  cvs: readonly { id: string; code: string }[];
  mobilisations: readonly { id: string; code: string }[];
  today: string;
  formatIsoDate: (iso: string) => string;
}) {
  if (!cvs.length && !mobilisations.length) return null;
  let items: WorkerWelfareItem[];
  let t: Awaited<ReturnType<typeof getT>>;
  try {
    if (await featureOff(WELFARE_CARD_FEATURE)) return null;
    [items, t] = await Promise.all([getWorkerWelfare({ cvs, mobilisations }), getT("worker-welfare")]);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Worker insurance card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!items.length) return null;
  const official = [
    { key: "pbby", source: BEFORE_YOU_FLY_SOURCES.pbby },
    { key: "madad", source: BEFORE_YOU_FLY_SOURCES.madad },
  ] as const;

  return (
    <div data-testid="worker-welfare-card">
      <SectionCard icon={<ShieldPlus aria-hidden="true" />} title={t("card.title")} description={t("card.description")}>
        <div className="space-y-5 text-sm">
          {items.map((item) => {
            const href = helplineHref(item.insurerHelpline);
            const ended = item.policyEndsOn ? daysBetween(today, item.policyEndsOn) < 0 : false;
            const hasPolicy = Boolean(item.policyNumberMasked || item.insurerName || item.insurerHelpline || item.policyEndsOn);
            return (
              <section key={item.code} aria-label={t("card.for", { code: item.code })} className="space-y-2 rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">{t("card.for", { code: item.code })}</p>
                {hasPolicy ? (
                  <dl className="grid gap-2">
                    <div>
                      <dt className="text-xs text-muted-foreground">{t("policy.label")}</dt>
                      <dd className="font-medium text-foreground">
                        {item.scheme ? t(`scheme.${item.scheme}`) : t("scheme.unknown")}
                        {item.policyNumberMasked ? <span className="ml-2 font-mono font-normal">{item.policyNumberMasked}</span> : null}
                      </dd>
                    </div>
                    {item.insurerName ? (
                      <div>
                        <dt className="text-xs text-muted-foreground">{t("insurer.label")}</dt>
                        <dd className="text-foreground">{item.insurerName}</dd>
                      </div>
                    ) : null}
                    {item.insurerHelpline ? (
                      <div>
                        <dt className="text-xs text-muted-foreground">{t("helpline.label")}</dt>
                        <dd>
                          {href ? (
                            <a href={href} className={LINK} {...(href.startsWith("https://") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                              {href.startsWith("tel:") ? <Phone aria-hidden="true" className="size-3.5" /> : null}
                              {item.insurerHelpline}
                              {href.startsWith("https://") ? <span className="sr-only"> {t("link.newTab")}</span> : null}
                            </a>
                          ) : (
                            <span className="text-foreground">{item.insurerHelpline}</span>
                          )}
                        </dd>
                      </div>
                    ) : null}
                    {item.policyStartsOn || item.policyEndsOn ? (
                      <div>
                        <dt className="text-xs text-muted-foreground">{t("cover.label")}</dt>
                        <dd className="text-foreground">
                          {item.policyStartsOn && item.policyEndsOn
                            ? t("cover.range", { from: formatIsoDate(item.policyStartsOn), to: formatIsoDate(item.policyEndsOn) })
                            : item.policyEndsOn
                              ? t("cover.until", { date: formatIsoDate(item.policyEndsOn) })
                              : t("cover.from", { date: formatIsoDate(item.policyStartsOn!) })}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                ) : null}
                {ended ? <p className="font-medium text-danger-strong">{t("cover.ended")}</p> : null}
                {item.pdot ? (
                  <p className="text-foreground">
                    <span className="font-medium">{t("pdot.label")}</span>{" "}
                    {item.pdot.status === "attended"
                      ? item.pdot.on
                        ? t("pdot.attendedOn", { date: formatIsoDate(item.pdot.on) })
                        : t("pdot.attended")
                      : item.pdot.status === "not_needed"
                        ? t("pdot.notNeeded")
                        : item.pdot.on
                          ? t("pdot.bookedOn", { date: formatIsoDate(item.pdot.on) })
                          : t("pdot.pending")}
                    {item.pdot.centre && item.pdot.status !== "attended" ? ` ${t("pdot.centre", { centre: item.pdot.centre })}` : ""}
                  </p>
                ) : null}
              </section>
            );
          })}
          <p className="text-foreground">{t("card.keepCopy")}</p>
          <ul className="space-y-2">
            {official.map(({ key, source }) => (
              <li key={key} className="space-y-0.5">
                <a href={source.url} target="_blank" rel="noopener noreferrer" className={LINK}>
                  {t(`official.${key}`)}
                  <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
                  <span className="sr-only"> {t("link.newTab")}</span>
                </a>
                <p className="text-xs text-muted-foreground">{source.label}</p>
              </li>
            ))}
          </ul>
        </div>
      </SectionCard>
    </div>
  );
}
