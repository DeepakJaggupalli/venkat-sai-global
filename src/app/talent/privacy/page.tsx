import { Download, Eye, FileSearch, ListChecks, Scale, ShieldCheck, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ConsentPreferences } from "@/components/privacy/consent-preferences";
import { Callout } from "@/components/shared/callout";
import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { intlLocaleOf } from "@/components/talent/labels";
import { GrievanceOfficerCard } from "@/components/talent/privacy/grievance-officer-card";
import { ConsentsForm, DataRequestForm, DisclosureForm, VisibilityForm, type ConsentRow } from "@/components/talent/privacy/privacy-forms";
import { Button } from "@/components/ui/button";
import { getLocale, getT } from "@/i18n/server";
import { parsePage, type SearchParams } from "@/lib/http";
import { requireCandidate } from "@/modules/candidates/guard";
import { getCandidateProfileDetail, listBlockedOrganizations, listProfileAccessHistory } from "@/modules/candidates/queries";
import { selfActor } from "@/modules/candidates/service";
import { getSingletonData } from "@/modules/content/public-queries";
import { getConsentState } from "@/modules/identity/consent";
import { CORRECTION_FIELDS, daysLeft, OPEN_DATA_REQUEST_STATUSES } from "@/modules/privacy/constants";
import { deletionHolds } from "@/modules/privacy/holds";
import { getSettings } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";

import { getAgeGateForCandidate } from "../onboarding/_lib/state";
import { requestCorrection, requestDataExport, requestDeletion, saveConsents, savePrivacySettings, saveVisibility, searchOrganizationsToBlock } from "./actions";
import { ELSEWHERE_PURPOSES, LEDGER_PURPOSES, MINOR_BLOCKED_PURPOSES, MODULE_PURPOSES } from "./_lib/consents";
import { listMyDataRequests } from "./_lib/data-requests";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("talent-account");
  return { title: t("privacy.title") };
}

const PATH = "/talent/privacy";

/**
 * /talent/privacy (spec 8.7): visibility, field-level disclosure, block list, consent dashboard,
 * cookie choices, data rights (download, correction, deletion / closing the account), grievance
 * route and the log of organisations that viewed the candidate's contact details or profile.
 */
export default async function TalentPrivacyPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requireCandidate();
  const gate = await getAgeGateForCandidate(session.candidate);
  if (gate.state !== "complete") redirect("/talent/onboarding");

  const params = await searchParams;
  const accessPage = parsePage({ page: params.accessPage, pageSize: "10" }, { defaultSize: 10, maxSize: 10 });
  const selfService = await featureOn("privacy.self_service");
  const [t, tp, tw, locale, detail, consentState, requests, access, settings, holds, siteSettings] = await Promise.all([
    getT("talent-account"),
    getT("talent-profile"),
    getT("worker-privacy"),
    getLocale(),
    getCandidateProfileDetail(selfActor(session)),
    getConsentState(session.user.id, [...LEDGER_PURPOSES, ...MODULE_PURPOSES, ...ELSEWHERE_PURPOSES]),
    listMyDataRequests(session.user.id),
    listProfileAccessHistory(session, accessPage),
    getSettings(["privacy.data_request_sla_days", "privacy.grievance_ack_hours", "privacy.grievance_resolution_days"]),
    selfService ? deletionHolds(session.user.id) : Promise.resolve([]),
    selfService ? getSingletonData("site_settings").catch(() => null) : Promise.resolve(null),
  ]);
  if (!detail) redirect("/talent");

  const loc = intlLocaleOf(locale);
  const fmtDate = (d: Date | null) => (d ? new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", year: "numeric" }).format(d) : null);
  // Open deletion requests also say how many days are left until the due date (privacy.self_service).
  const daysLeftText = (r: (typeof requests)[number]): string | null => {
    if (!selfService || r.type !== "deletion" || !r.dueAt || !OPEN_DATA_REQUEST_STATUSES.includes(r.status)) return null;
    const days = daysLeft(r.dueAt);
    return days < 0 ? tw("requests.overdue") : days === 0 ? tw("requests.dueToday") : tw("requests.daysLeft", { count: days });
  };
  const blocked = await listBlockedOrganizations(session, detail.privacy.blockedOrganizationIds);
  const minor = gate.minor;

  const consentRows: ConsentRow[] = [...LEDGER_PURPOSES, ...MODULE_PURPOSES].map((purpose) => ({
    purpose,
    granted: consentState[purpose]?.granted ?? false,
    at: fmtDate(consentState[purpose]?.at ?? null),
    editable: true,
    blockedForMinor: MINOR_BLOCKED_PURPOSES.includes(purpose),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("privacy.title")}
        description={t("privacy.description")}
        breadcrumbs={[{ label: tp("breadcrumb.portal"), href: "/talent" }, { label: t("privacy.title") }]}
        actions={[{ label: tp("profile.preview"), href: "/talent/profile/preview", icon: <Eye aria-hidden="true" />, variant: "outline" }]}
      />

      {minor ? (
        <Callout tone="info" title={t("privacy.minor.title")}>
          <p>{t("privacy.minor.description")}</p>
        </Callout>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard id="visibility" title={t("visibility.title")} description={t("visibility.description")} headingLevel="h2">
          <VisibilityForm action={saveVisibility} visibility={detail.profile.visibility} isOpenToWork={detail.profile.isOpenToWork} />
        </SectionCard>
        <SectionCard id="disclosure" title={t("disclosure.title")} description={t("disclosure.description")} headingLevel="h2">
          <DisclosureForm
            action={savePrivacySettings}
            search={searchOrganizationsToBlock}
            defaults={{
              showFullNameToEmployers: detail.privacy.showFullNameToEmployers,
              showContactToUnlockedOnly: detail.privacy.showContactToUnlockedOnly,
              showPhoto: detail.privacy.showPhoto,
              showCurrentEmployer: detail.privacy.showCurrentEmployer,
              allowDirectContact: detail.privacy.allowDirectContact,
              allowPartnerSubmissions: detail.privacy.allowPartnerSubmissions,
              blocked: blocked.map((o) => ({ value: o.id, label: o.name })),
            }}
          />
        </SectionCard>
      </div>

      <SectionCard id="consents" title={t("consent.title")} description={t("consent.description")} headingLevel="h2" icon={<ShieldCheck aria-hidden="true" className="size-5" />}>
        <ConsentsForm action={saveConsents} rows={consentRows} minor={minor} />
        <div className="mt-6 border-t pt-4">
          <h3 className="text-sm font-semibold">{t("consent.elsewhere")}</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {ELSEWHERE_PURPOSES.map((purpose) => {
              const state = consentState[purpose];
              return (
                <li key={purpose} className="flex flex-col gap-1 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    <span className="font-medium">{t(`consent.${purpose}`)}</span>
                    <span className="block text-muted-foreground">{t(`consent.${purpose}.hint`)}</span>
                  </span>
                  <StatusBadge tone={state?.granted ? "success" : "neutral"} size="sm">
                    {state ? (state.granted ? t("consent.given") : t("consent.notGiven")) : t("consent.never")}
                  </StatusBadge>
                </li>
              );
            })}
          </ul>
        </div>
      </SectionCard>

      <SectionCard id="cookies" title={t("cookies.title")} description={t("cookies.description")} headingLevel="h2">
        <ConsentPreferences source="account_privacy" />
      </SectionCard>

      <SectionCard id="requests" title={t("requests.title")} description={t("requests.description", { days: Number(settings["privacy.data_request_sla_days"]) })} headingLevel="h2">
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 rounded-lg border p-4">
            <h3 className="flex items-center gap-2 font-semibold">
              <Download aria-hidden="true" className="size-4" />
              {t("requests.export.title")}
            </h3>
            {selfService ? (
              <div className="space-y-2 rounded-md bg-surface-subtle p-3 text-sm" data-testid="privacy-my-data-entry">
                <p className="flex items-center gap-2 font-medium">
                  <ListChecks aria-hidden="true" className="size-4" />
                  {tw("entry.title")}
                </p>
                <p className="text-muted-foreground">{tw("entry.description")}</p>
                <Button asChild size="sm">
                  <Link href={`${PATH}/my-data`}>{tw("entry.open")}</Link>
                </Button>
              </div>
            ) : null}
            <p className="text-sm text-muted-foreground">{t("requests.export.description")}</p>
            <Button asChild variant="outline" size="sm">
              <a href={`${PATH}/download`} download>
                {t("requests.export.download")}
              </a>
            </Button>
            <p className="text-sm text-muted-foreground">{t("requests.export.full")}</p>
            <DataRequestForm action={requestDataExport} kind="export" />
          </div>
          <div className="space-y-3 rounded-lg border p-4">
            <h3 className="flex items-center gap-2 font-semibold">
              <FileSearch aria-hidden="true" className="size-4" />
              {t("requests.correction.title")}
            </h3>
            <p className="text-sm text-muted-foreground">{t("requests.correction.description")}</p>
            {selfService ? (
              <p className="text-sm text-muted-foreground">
                {tw("correction.selfEdit")}{" "}
                <Link className="font-medium text-teal-strong underline underline-offset-4" href="/talent/profile">
                  {tw("correction.selfEditLink")}
                </Link>
              </p>
            ) : null}
            <DataRequestForm
              action={requestCorrection}
              kind="correction"
              correctionPicker={
                selfService
                  ? { legend: tw("correction.legend"), hint: tw("correction.hint"), options: CORRECTION_FIELDS.map((value) => ({ value, label: tw(`correction.field.${value}`) })) }
                  : undefined
              }
            />
          </div>
          <div className="space-y-3 rounded-lg border border-danger-soft p-4">
            <h3 className="flex items-center gap-2 font-semibold">
              <Trash2 aria-hidden="true" className="size-4" />
              {t("requests.deletion.title")}
            </h3>
            <p className="text-sm text-muted-foreground">{t("requests.deletion.description")}</p>
            <details className="rounded-md bg-surface-subtle p-3 text-sm">
              <summary className="cursor-pointer font-medium">{t("requests.deletion.effectsTitle")}</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                <li>{t("requests.deletion.effect1")}</li>
                <li>{t("requests.deletion.effect2")}</li>
                <li>{t("requests.deletion.effect3")}</li>
              </ul>
              <p className="mt-3 font-medium">{t("requests.deletion.retentionTitle")}</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
                <li>{t("requests.deletion.retention1")}</li>
                <li>{t("requests.deletion.retention2")}</li>
                <li>{t("requests.deletion.retention3")}</li>
              </ul>
            </details>
            <DataRequestForm
              action={requestDeletion}
              kind="deletion"
              holds={selfService ? { title: tw("holds.title"), items: [...holds.map((h) => tw(`holds.${h.key}`)), tw("holds.always")] } : undefined}
            />
          </div>
        </div>

        <div className="mt-6">
          <h3 className="text-sm font-semibold">{t("requests.mine")}</h3>
          {requests.length ? (
            <DataTable
              caption={t("requests.mine")}
              rows={requests}
              getRowId={(r) => r.id}
              columns={[
                { id: "code", header: t("requests.col.code"), primary: true, cell: (r) => <span className="font-mono text-sm">{r.code}</span> },
                { id: "type", header: t("requests.col.type"), cell: (r) => t(`requests.type.${r.type}`) },
                { id: "status", header: t("requests.col.status"), cell: (r) => <StatusBadge status={r.status} size="sm">{t(`requests.status.${r.status}`)}</StatusBadge> },
                { id: "created", header: t("requests.col.created"), cell: (r) => fmtDate(r.createdAt) },
                {
                  id: "due",
                  header: t("requests.col.due"),
                  cell: (r) => {
                    if (r.completedAt) return fmtDate(r.completedAt);
                    const left = daysLeftText(r);
                    return (
                      <>
                        {fmtDate(r.dueAt)}
                        {left ? <span className="block text-xs text-muted-foreground">{left}</span> : null}
                      </>
                    );
                  },
                },
                {
                  id: "file",
                  header: t("requests.col.file"),
                  cell: (r) =>
                    r.export ? (
                      <a className="font-medium text-primary underline-offset-4 hover:underline" href={r.export.href}>
                        {t("requests.file.download", { date: fmtDate(r.export.expiresAt) ?? "" })}
                      </a>
                    ) : r.exportExpired ? (
                      <span className="text-sm text-muted-foreground">{t("requests.file.expired")}</span>
                    ) : null,
                },
              ]}
            />
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">{t("requests.none")}</p>
          )}
        </div>
      </SectionCard>

      <SectionCard id="access-log" title={t("access.title")} description={t("access.description")} headingLevel="h2">
        {access.items.length ? (
          <>
            <DataTable
              caption={t("access.title")}
              rows={access.items}
              getRowId={(r) => `${r.occurredAt.toISOString()}-${r.dataCategory}-${r.organizationName ?? "vs"}`}
              columns={[
                { id: "who", header: t("access.col.who"), primary: true, cell: (r) => (r.byVenkatSai ? t("access.venkatSai") : (r.organizationName ?? t("access.organisation"))) },
                { id: "what", header: t("access.col.what"), cell: (r) => t(`access.category.${r.dataCategory}`) === `access.category.${r.dataCategory}` ? r.dataCategory : t(`access.category.${r.dataCategory}`) },
                { id: "when", header: t("access.col.when"), cell: (r) => fmtDate(r.occurredAt) },
              ]}
            />
            <Pagination
              pathname={PATH}
              searchParams={params}
              param="accessPage"
              page={access.page}
              pageCount={access.pageCount}
              total={access.total}
              pageSize={access.pageSize}
              itemLabel={t("access.itemLabel")}
            />
          </>
        ) : (
          <EmptyState size="sm" title={t("access.empty")} description={t("access.emptyDescription")} />
        )}
      </SectionCard>

      <SectionCard id="grievance" title={t("grievance.title")} headingLevel="h2" icon={<Scale aria-hidden="true" className="size-5" />}>
        <p className="text-sm text-muted-foreground">
          {t("grievance.description", { hours: Number(settings["privacy.grievance_ack_hours"]), days: Number(settings["privacy.grievance_resolution_days"]) })}
        </p>
        {selfService ? (
          <div className="mt-4">
            <GrievanceOfficerCard
              officer={siteSettings?.grievanceOfficer}
              labels={{
                title: tw("grievance.officer.title"),
                notPublished: tw("grievance.officer.notPublished"),
                name: tw("grievance.officer.name"),
                email: tw("grievance.officer.email"),
                phone: tw("grievance.officer.phone"),
                address: tw("grievance.officer.address"),
              }}
            />
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-3">
          <Button asChild variant="outline" size="sm">
            <Link href="/grievance">{t("grievance.raise")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/legal/privacy-policy">{t("grievance.policy")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/legal/data-rights">{t("grievance.rights")}</Link>
          </Button>
        </div>
      </SectionCard>
    </div>
  );
}
