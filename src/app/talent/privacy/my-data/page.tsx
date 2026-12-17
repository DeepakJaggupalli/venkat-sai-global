import { Briefcase, CalendarCheck, Download, FileText, FolderOpen, MessageSquare, ShieldCheck, UserCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { intlLocale } from "@/components/jobs/labels";
import { Callout } from "@/components/shared/callout";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { PrintButton } from "@/components/talent/career/career-client";
import { Button } from "@/components/ui/button";
import { getLocale, getT } from "@/i18n/server";
import { env } from "@/lib/env";
import { formatDate, maskEmail, maskPhone } from "@/lib/format";
import { requireFeature } from "@/modules/settings/feature-gate";

import { requireOnboardedCandidate } from "../../_lib/guard";
import { stageLabel, stageTone } from "../../applications/_lib/stage";
import { buildMyDataSummary } from "../_lib/my-data";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("worker-privacy");
  return { title: t("myData.title") };
}

const PRIVACY_PATH = "/talent/privacy";

/**
 * "What we hold" (DPDP Act s.11): a readable summary of the signed-in person's own data with counts and short lists,
 * built live by buildMyDataSummary. No identity numbers, message text, staff notes or rejection reasons. Linked from
 * /talent/privacy; printable; the same data is in the JSON download.
 */
export default async function MyDataPage() {
  await requireFeature("privacy.self_service");
  const session = await requireOnboardedCandidate();
  const [t, ta, tp, locale, data] = await Promise.all([
    getT("worker-privacy"),
    getT("talent-account"),
    getT("talent-profile"),
    getLocale(),
    buildMyDataSummary(session),
  ]);
  const fmt = (d: Date | string | null) => (d ? formatDate(d, { timeZone: env().DEFAULT_TIMEZONE, locale: intlLocale(locale) }) : null);
  const none = <span className="text-muted-foreground">{t("myData.none")}</span>;
  const verified = (ok: boolean) => (
    <StatusBadge tone={ok ? "success" : "neutral"} size="sm">
      {ok ? t("account.verified") : t("account.notVerified")}
    </StatusBadge>
  );
  const onFile = (ok: boolean) => (ok ? t("profile.onFile") : <span className="text-muted-foreground">{t("profile.notOnFile")}</span>);
  const docType = (d: (typeof data.documents)[number]) => tp(d.kind === "document" ? `enum.documentType.${d.type}` : `enum.credentialType.${d.type}`);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("myData.title")}
        description={t("myData.description")}
        breadcrumbs={[{ label: tp("breadcrumb.portal"), href: "/talent" }, { label: ta("privacy.title"), href: PRIVACY_PATH }, { label: t("myData.title") }]}
        meta={<span data-testid="my-data-generated">{t("myData.generated", { date: fmt(data.generatedAt) ?? "" })}</span>}
        actions={[
          <PrintButton key="print" label={t("myData.print")} />,
          <Button key="download" asChild variant="outline" className="print:hidden">
            <a href={`${PRIVACY_PATH}/download`} download>
              <Download aria-hidden="true" />
              {t("myData.download")}
            </a>
          </Button>,
        ]}
      />

      <Callout tone="info">{t("myData.notShown")}</Callout>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title={t("account.title")} headingLevel="h2" icon={<UserCircle aria-hidden="true" className="size-5" />}>
          <KeyValueList
            dense
            items={[
              { label: t("account.name"), value: data.account.displayName },
              {
                label: t("account.email"),
                value: data.account.email ? (
                  <span className="flex flex-wrap items-center gap-2">
                    {maskEmail(data.account.email)} {verified(data.account.emailVerified)}
                  </span>
                ) : (
                  t("account.notGiven")
                ),
              },
              {
                label: t("account.phone"),
                value: data.account.phone ? (
                  <span className="flex flex-wrap items-center gap-2">
                    {maskPhone(data.account.phone)} {verified(data.account.phoneVerified)}
                  </span>
                ) : (
                  t("account.notGiven")
                ),
              },
            ]}
          />
        </SectionCard>

        <SectionCard
          title={t("profile.title")}
          headingLevel="h2"
          icon={<FileText aria-hidden="true" className="size-5" />}
          action={{ label: t("profile.edit"), href: "/talent/profile", variant: "outline" }}
        >
          <KeyValueList
            dense
            items={[
              { label: t("profile.completeness"), value: t("profile.completenessValue", { value: data.profile.completeness }) },
              { label: t("profile.legalName"), value: onFile(data.profile.legalNameOnFile) },
              { label: t("profile.dateOfBirth"), value: onFile(data.profile.dateOfBirthOnFile) },
              { label: t("profile.passport"), value: onFile(data.profile.passportOnFile) },
              { label: t("profile.updated"), value: fmt(data.profile.updatedAt) },
            ]}
          />
        </SectionCard>

        <SectionCard title={t("cvs.title")} headingLevel="h2" icon={<FolderOpen aria-hidden="true" className="size-5" />}>
          <div className="space-y-4 text-sm">
            <div>
              <h3 className="font-semibold">{t("cvs.profile")}</h3>
              <p className="text-muted-foreground">
                {data.cvs.hasProfileCv
                  ? data.cvs.profileCvUpdatedAt
                    ? t("cvs.profileUpdated", { date: fmt(data.cvs.profileCvUpdatedAt) ?? "" })
                    : t("cvs.profileOnFile")
                  : t("cvs.profileNone")}
              </p>
            </div>
            <div>
              <h3 className="font-semibold">{t("cvs.sent")}</h3>
              {!data.cvs.phoneVerified ? (
                <p className="text-muted-foreground">{t("cvs.phoneNotVerified")}</p>
              ) : data.cvs.sent.length ? (
                <ul className="mt-2 divide-y rounded-lg border">
                  {data.cvs.sent.map((cv) => (
                    <li key={cv.code} className="flex flex-wrap items-center justify-between gap-2 p-3">
                      <span>
                        <span className="font-medium">{cv.trade}</span>
                        <span className="block text-muted-foreground">
                          {t("cvs.ref", { code: cv.code })} · {t("cvs.sentOn", { date: fmt(cv.sentAt) ?? "" })}
                        </span>
                      </span>
                      <StatusBadge tone="info" size="sm">
                        {t(`stage.${cv.status}`)}
                      </StatusBadge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground">{t("cvs.sentNone")}</p>
              )}
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title={t("applications.title")}
          description={t("applications.total", { count: data.applications.total })}
          headingLevel="h2"
          icon={<Briefcase aria-hidden="true" className="size-5" />}
          action={data.applications.total ? { label: t("applications.all"), href: "/talent/applications", variant: "outline" } : undefined}
        >
          {data.applications.items.length ? (
            <>
              <ul className="divide-y rounded-lg border text-sm">
                {data.applications.items.map((a) => (
                  <li key={a.code} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <span>
                      <span className="font-medium">{a.jobTitle}</span>
                      <span className="block text-muted-foreground">
                        {a.employerName} · {t("applications.sentOn", { date: fmt(a.submittedAt) ?? "" })}
                      </span>
                    </span>
                    <StatusBadge tone={stageTone(a.stage)} size="sm">
                      {stageLabel(a.stage, locale)}
                    </StatusBadge>
                  </li>
                ))}
              </ul>
              {data.applications.total > data.applications.items.length ? (
                <p className="mt-2 text-sm text-muted-foreground">{t("myData.showing", { shown: data.applications.items.length, total: data.applications.total })}</p>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{t("applications.none")}</p>
          )}
        </SectionCard>

        <SectionCard title={t("bookings.title")} headingLevel="h2" icon={<CalendarCheck aria-hidden="true" className="size-5" />}>
          {data.bookings.length ? (
            <ul className="divide-y rounded-lg border text-sm">
              {data.bookings.map((b) => (
                <li key={b.code} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span>
                    <span className="font-medium">{b.title}</span>
                    <span className="block text-muted-foreground">
                      {t(`bookings.kind.${b.kind}`)} · {fmt(b.date)} · {b.code}
                    </span>
                  </span>
                  <StatusBadge tone={b.status === "booked" ? "info" : b.status === "attended" ? "success" : "neutral"} size="sm">
                    {t(`bookings.status.${b.status}`)}
                  </StatusBadge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("bookings.none")}</p>
          )}
        </SectionCard>

        <SectionCard
          title={t("documents.title")}
          headingLevel="h2"
          icon={<FileText aria-hidden="true" className="size-5" />}
          action={{ label: t("documents.manage"), href: "/talent/profile", variant: "outline" }}
        >
          {data.documents.length ? (
            <ul className="divide-y rounded-lg border text-sm">
              {data.documents.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span>
                    <span className="font-medium">{d.title?.trim() || docType(d)}</span>
                    <span className="block text-muted-foreground">
                      {docType(d)} · {t("documents.uploaded", { date: fmt(d.uploadedAt) ?? "" })}
                    </span>
                  </span>
                  <StatusBadge tone={d.status === "verified" ? "success" : d.status === "rejected" ? "danger" : d.status === "pending" ? "info" : "neutral"} size="sm">
                    {t(`documents.status.${d.status}`)}
                  </StatusBadge>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("documents.none")}</p>
          )}
        </SectionCard>

        <SectionCard
          title={t("consents.title")}
          headingLevel="h2"
          icon={<ShieldCheck aria-hidden="true" className="size-5" />}
          action={{ label: t("consents.manage"), href: `${PRIVACY_PATH}#consents`, variant: "outline" }}
        >
          {data.consents.length ? (
            <ul className="divide-y rounded-lg border text-sm">
              {data.consents.map((c) => (
                <li key={c.purpose} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span className="font-medium">{t(`consent.${c.purpose}`)}</span>
                  <span className="flex flex-wrap items-center gap-2 text-muted-foreground">
                    <StatusBadge tone={c.granted ? "success" : "neutral"} size="sm">
                      {c.granted ? t("consents.given") : t("consents.withdrawn")}
                    </StatusBadge>
                    {t("consents.on", { date: fmt(c.at) ?? "" })}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t("consents.none")}</p>
          )}
        </SectionCard>

        <SectionCard
          title={t("messages.title")}
          description={t("messages.note")}
          headingLevel="h2"
          icon={<MessageSquare aria-hidden="true" className="size-5" />}
          action={data.messages.threads ? { label: t("messages.open"), href: "/talent/messages", variant: "outline" } : undefined}
        >
          <KeyValueList
            dense
            items={[
              { label: t("messages.threads"), value: String(data.messages.threads) },
              { label: t("messages.unread"), value: String(data.messages.unreadThreads) },
              { label: t("messages.last"), value: fmt(data.messages.lastMessageAt) ?? none },
              { label: t("messages.notifications"), value: String(data.notifications.total) },
            ]}
          />
        </SectionCard>
      </div>

      <div className="flex flex-wrap gap-3 print:hidden">
        <Button asChild>
          <Link href={`${PRIVACY_PATH}#requests`}>{t("myData.correct")}</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href={PRIVACY_PATH}>{t("myData.back")}</Link>
        </Button>
      </div>
    </div>
  );
}
