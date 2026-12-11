import { ShieldCheck } from "lucide-react";
import { unstable_rethrow } from "next/navigation";

import { PillLink, SectionCard } from "@/components/dashboard";
import type { Locale } from "@/i18n/config";
import { getLocale, getT } from "@/i18n/server";
import { logger } from "@/lib/logger";
import type { SessionUser } from "@/modules/identity/session";
import { partnerMoneyReportHref } from "@/modules/partner-trust/links";
import { listReporterPartners } from "@/modules/partner-trust/queries";
import type { ReporterPartnerOption } from "@/modules/partner-trust/types";
import { featureOff } from "@/modules/settings/feature-gate";
import { verifyStaffHref } from "@/modules/staff-check/links";

/** Card copy (staff-check `partner.card.*`); `body` is already filled with the partner names. */
export type PartnerSafetyLabels = { title: string; body: string; report: string; check: string };

/** The card itself: nothing without partners. Both links carry the page language. */
export function PartnerSafetyCardView({ partners, labels, locale }: { partners: readonly ReporterPartnerOption[]; labels: PartnerSafetyLabels; locale: Locale }) {
  if (!partners.length) return null;
  return (
    <SectionCard title={labels.title} icon={ShieldCheck}>
      <div className="space-y-3" data-testid="partner-safety-card">
        <p className="text-sm text-muted-foreground">{labels.body}</p>
        <div className="flex flex-wrap gap-2">
          <PillLink action={{ label: labels.report, href: partnerMoneyReportHref(locale), variant: "primary" }} />
          <PillLink action={{ label: labels.check, href: verifyStaffHref(locale, "check"), variant: "secondary" }} />
        </div>
      </div>
    </SectionCard>
  );
}

/**
 * People Portal home: for a worker whose profile a sourcing partner submitted (last 24 months), names the partners,
 * says partners must never take money and links to the report form and the check. Nothing while ops.partner_trust
 * or site.staff_check is off, without partners, or when loading fails (only the error name is logged). The page
 * renders it for adults only.
 */
export async function PartnerSafetyHomeCard({ user }: { user: SessionUser }) {
  let partners: ReporterPartnerOption[];
  try {
    if (await featureOff("ops.partner_trust", "site.staff_check")) return null;
    partners = await listReporterPartners(user);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Partner safety home card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!partners.length) return null;
  const [t, locale] = await Promise.all([getT("staff-check"), getLocale()]);
  const labels: PartnerSafetyLabels = {
    title: t("partner.card.title"),
    body: t("partner.card.body", { partners: partners.map((p) => p.name).join(", ") }),
    report: t("partner.card.report"),
    check: t("partner.card.check"),
  };
  return <PartnerSafetyCardView partners={partners} labels={labels} locale={locale} />;
}
