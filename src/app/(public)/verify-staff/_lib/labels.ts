import "server-only";

import type { TFunction } from "@/i18n/server";
import { MONEY_REPORT_KIND } from "@/modules/partner-trust/rules";
import { FRAUD_REPORT_KINDS } from "@/modules/staff-check/rules";

import type { CheckFormLabels } from "../_components/check-form";
import type { ReportFormLabels } from "../_components/report-form";

/**
 * Label props for the two client forms of /verify-staff, built on the server from the staff-check namespace (and the
 * public-safety strings it reuses). Placeholders such as {name}, {role} and {code} are filled in the browser.
 * `partnerTrust` (ops.partner_trust on): the hint about checking sourcing partners and the partner report kind.
 */
export function checkFormLabels(t: TFunction, opts: { partnerTrust?: boolean } = {}): CheckFormLabels {
  return {
    label: t("check.label"),
    hint: t("check.hint"),
    partnerHint: opts.partnerTrust ? t("check.partnerHint") : undefined,
    submit: t("check.submit"),
    checking: t("check.checking"),
    privacy: t("check.privacy"),
    result: {
      staffTitle: t("result.staff.title"),
      staffRole: t("result.staff.role"),
      staffBody: t("result.staff.body"),
      staffCaution: t("result.staff.caution"),
      partnerTitle: t("result.partner.title"),
      partnerArea: t("result.partner.area"),
      partnerBody: t("result.partner.body"),
      partnerCaution: t("result.partner.caution"),
      partnerReport: t("result.partner.report"),
      officePhone: t("result.office.phone"),
      officeEmail: t("result.office.email"),
      officeBody: t("result.office.body"),
      notFoundTitle: t("result.notFound.title"),
      notFoundBody: t("result.notFound.body"),
      report: { phone: t("result.report.phone"), email: t("result.report.email"), staff_id: t("result.report.staff_id") },
    },
    errors: { title: t("error.checkTitle"), query: t("error.query"), tooMany: t("error.tooManyChecks"), off: t("error.off"), generic: t("error.generic") },
  };
}

export function reportFormLabels(t: TFunction, tSafety: TFunction, opts: { keepDays: number; partnerTrust?: boolean }): ReportFormLabels {
  return {
    kindLegend: t("report.kind"),
    kinds: FRAUD_REPORT_KINDS.filter((kind) => opts.partnerTrust || kind !== MONEY_REPORT_KIND).map((kind) => ({ value: kind, label: t(`kind.${kind}`) })),
    paidLegend: t("report.paid"),
    paidYes: t("paid.yes"),
    paidNo: t("paid.no"),
    suspect: t("report.suspect"),
    suspectHint: t("report.suspectHint"),
    partner: t("report.partner"),
    partnerHint: t("report.partnerHint"),
    partnerNone: t("report.partnerNone"),
    details: t("report.details"),
    detailsHint: t("report.detailsHint"),
    evidence: t("report.evidence"),
    evidenceHint: t("report.evidenceHint"),
    removeFile: t("report.removeFile"),
    contactTitle: t("report.contactTitle"),
    contactHint: t("report.contactHint"),
    name: t("report.name"),
    phone: t("report.phone"),
    email: t("report.email"),
    consent: t("report.consent"),
    signedIn: t("report.signedIn"),
    privacy: t("report.privacy", { days: opts.keepDays }),
    optional: t("report.optional"),
    submit: t("report.submit"),
    sending: t("report.sending"),
    sent: {
      title: t("sent.title"),
      code: t("sent.code"),
      next: t("sent.next"),
      paidTitle: t("sent.paidTitle"),
      paidBody: tSafety("help.cyber"),
      cyberLink: tSafety("help.cyberLink"),
      external: tSafety("help.external"),
      another: t("sent.another"),
    },
    errors: {
      title: t("error.reportTitle"),
      kind: t("error.kind"),
      paid: t("error.paid"),
      details: t("error.details"),
      tooLong: t("error.tooLong"),
      phone: t("error.phone"),
      email: t("error.email"),
      consent: t("error.consent"),
      evidence: t("error.evidence"),
      partner: t("error.partner"),
      tooMany: t("error.tooManyReports"),
      invalid: t("error.invalid"),
      off: t("error.off"),
      generic: t("error.generic"),
      network: t("error.network"),
    },
  };
}
