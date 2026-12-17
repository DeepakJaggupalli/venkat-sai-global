import Link from "next/link";

import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { IfFeature } from "@/components/shared/if-feature";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import { intlLocale, resultTone } from "@/components/training/training-rules";
import type { AttendanceStatus } from "@/db/schema/training";
import { getLocale, getT } from "@/i18n/server";
import { formatDateTime } from "@/lib/format";
import { practiceTestPath, practiceTestsForTrade } from "@/modules/practice-tests/content";
import type { TraineeBatchView } from "@/modules/training/batch-days";
import { classDaysLabel, classTimeParts } from "@/modules/training/timetable";

const DAY_TONES: Record<AttendanceStatus | "unmarked", Tone> = { present: "success", late: "warning", absent: "danger", excused: "info", unmarked: "neutral" };
const LINK = "font-medium text-teal-strong underline-offset-4 hover:underline";

/** The trainee's timetable, attendance by day, final trade test and certificate of attendance for one Venkat Sai batch. */
export async function BatchDaysPanel({ view, timeZone }: { view: TraineeBatchView; timeZone: string | null }) {
  const [t, locale] = await Promise.all([getT("talent-training"), getLocale()]);
  const fmt = intlLocale(locale);
  const { batch, summary, tradeTest, certificate } = view;
  const days = classDaysLabel(batch.classDays, fmt, "long");
  const time = classTimeParts(batch.classStartTime, batch.classEndTime, fmt);
  const practice = batch.tradeSlug ? practiceTestsForTrade(batch.tradeSlug)[0] : undefined;
  const testZone = tradeTest?.timezone ?? timeZone ?? batch.timezone ?? undefined;

  return (
    <SectionCard title={t("batchDays.title")} description={t("batchDays.description")} id="batch-days">
      <div className="space-y-5">
        <KeyValueList
          columns={2}
          emptyText={t("common.notProvided")}
          items={[
            { key: "trade", label: t("batchDays.trade"), value: batch.trade },
            { key: "days", label: t("batchDays.classDays"), value: days || t("batchDays.noTimetable") },
            { key: "time", label: t("batchDays.classTime"), value: time ? (time.end ? t("batchDays.timeRange", { start: time.start, end: time.end }) : time.start) : null },
            { key: "trainers", label: t("batchDays.trainers"), value: view.trainers.length ? view.trainers.join(", ") : null },
          ]}
        />

        {summary.counted > 0 ? (
          <div className="space-y-3">
            <p className="font-medium text-navy" data-testid="batch-days-summary">
              {t("batchDays.summary", { attended: summary.attended, counted: summary.counted })}
              {summary.percent === null ? null : ` (${summary.percent}%)`}
            </p>
            <DataTable
              caption={t("batchDays.caption")}
              rows={view.days}
              getRowId={(d) => d.date}
              columns={[
                { id: "date", header: t("batchDays.date"), primary: true, cell: (d) => <DateText value={d.date} dateOnly locale={fmt} /> },
                {
                  id: "status",
                  header: t("batchDays.status"),
                  cell: (d) => (
                    <StatusBadge size="sm" tone={DAY_TONES[d.status ?? "unmarked"]}>
                      {t(`batchDays.status.${d.status ?? "unmarked"}`)}
                    </StatusBadge>
                  ),
                },
              ]}
            />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("batchDays.noDays")}</p>
        )}

        <div className="space-y-2 border-t border-border pt-4" data-testid="batch-trade-test">
          <h3 className="font-medium text-navy">{t("batchDays.tradeTest")}</h3>
          {tradeTest ? (
            <>
              {tradeTest.status === "scheduled" ? (
                <p className="text-sm">
                  {tradeTest.place
                    ? t("batchDays.tradeTestScheduled", { date: formatDateTime(tradeTest.scheduledAt, { timeZone: testZone, locale: fmt }), place: tradeTest.place })
                    : t("batchDays.tradeTestScheduledNoPlace", { date: formatDateTime(tradeTest.scheduledAt, { timeZone: testZone, locale: fmt }) })}
                </p>
              ) : null}
              {tradeTest.status === "completed" ? (
                <p className="flex items-center gap-2 text-sm">
                  <span>{t("batchDays.tradeTestResult")}:</span>
                  <StatusBadge size="sm" tone={resultTone(tradeTest.result ?? "pending")}>
                    {t(`assessmentResult.${tradeTest.result ?? "pending"}`)}
                  </StatusBadge>
                </p>
              ) : null}
              <IfFeature feature="talent.assessments">
                <Link href="/talent/assessments" className={`${LINK} text-sm`}>
                  {t("batchDays.tradeTestLink")}
                </Link>
              </IfFeature>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{t("batchDays.tradeTestNone")}</p>
          )}
          {practice ? (
            <IfFeature feature="site.practice_tests">
              <p className="text-sm">
                <Link href={practiceTestPath(practice.slug)} className={LINK}>
                  {t("batchDays.practice")}
                </Link>{" "}
                <span className="text-muted-foreground">{t("batchDays.practiceHint")}</span>
              </p>
            </IfFeature>
          ) : null}
        </div>

        {certificate?.status === "approved" ? (
          <div className="space-y-1 border-t border-border pt-4" data-testid="batch-attendance-certificate">
            <h3 className="font-medium text-navy">{t("batchDays.attendanceCertificate")}</h3>
            <p className="text-sm">{t("batchDays.attendanceCertificateReady")}</p>
            <p className="text-sm text-muted-foreground">{t("batchDays.attendanceCertificateNote")}</p>
            <IfFeature feature="talent.certificates">
              <IfFeature feature="documents.enabled">
                <Link href="/talent/certificates" className={`${LINK} text-sm`}>
                  {t("batchDays.openCertificates")}
                </Link>
              </IfFeature>
            </IfFeature>
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}
