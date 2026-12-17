import { ArrowRight, Megaphone } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { SectionCard } from "@/components/dashboard";
import { intlLocale } from "@/components/jobs/labels";
import { featureForPortalPath } from "@/components/layout/portal-links";
import { sanitizeHref } from "@/components/layout/public-nav";
import { featureForPath } from "@/config/feature-paths";
import { formatDate } from "@/lib/format";
import { logger } from "@/lib/logger";
import { noticesTranslator } from "@/modules/notices/i18n";
import { listPortalNotices, type PortalNotice } from "@/modules/notices/queries";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { NoticeKindBadge } from "./notice-kind-badge";

const SWITCH = { talent: "talent.notices", recruiter: "partner.notices" } as const;

/**
 * "Notices" on a portal home: current announcements for the People Portal (in the worker's language) or the Partner
 * Portal (English). Renders nothing while the portal's switch is off, when there is no notice or when loading fails.
 * Links to switched-off pages are left out.
 */
export async function PortalNoticesCard({ audience, locale, timeZone }: { audience: "talent" | "recruiter"; locale: string; timeZone: string }) {
  let notices: PortalNotice[];
  let on: Awaited<ReturnType<typeof enabledFeatures>>;
  try {
    on = await enabledFeatures();
    if (!on.has(SWITCH[audience])) return null;
    notices = await listPortalNotices(audience, locale);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Portal notices card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!notices.length) return null;
  const t = noticesTranslator(locale);
  const loc = intlLocale(locale);
  const hrefOf = (url: string | null) => {
    const href = sanitizeHref(url);
    const key = href ? (featureForPath(href) ?? featureForPortalPath(href)) : null;
    return href && (!key || on.has(key)) ? href : null;
  };

  return (
    <SectionCard title={t("card.title")} description={t("card.description")} icon={Megaphone}>
      <ul className="divide-y divide-border" data-testid={`portal-notices-${audience}`}>
        {notices.map((n) => {
          const href = hrefOf(n.linkUrl);
          return (
            <li key={n.id} className="space-y-1.5 py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2">
                {n.kind === "general" ? null : <NoticeKindBadge kind={n.kind} label={t(`kind.${n.kind}`)} />}
                {n.endsAt ? <span className="text-xs text-muted-foreground">{t("card.until", { date: formatDate(n.endsAt, { timeZone, locale: loc }) })}</span> : null}
              </div>
              <p lang={n.title.lang} className="font-semibold text-foreground">
                {n.title.text}
              </p>
              {n.body ? (
                <p lang={n.body.lang} className="text-sm whitespace-pre-line text-muted-foreground">
                  {n.body.text}
                </p>
              ) : null}
              {href ? (
                <Link href={href} className="inline-flex items-center gap-1 text-sm font-semibold text-teal-strong underline underline-offset-4">
                  <span lang={n.linkLabel?.lang}>{n.linkLabel?.text ?? t("card.open")}</span>
                  <ArrowRight aria-hidden className="size-3.5" />
                </Link>
              ) : null}
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
