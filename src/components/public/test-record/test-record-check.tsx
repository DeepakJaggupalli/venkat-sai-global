import { CircleCheck, CircleMinus, CircleX, ClipboardList } from "lucide-react";

import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { StatusBadge } from "@/components/shared/status-badge";
import { intlLocale } from "@/components/training/training-rules";
import { getT } from "@/i18n/server";
import { featureOff } from "@/modules/settings/feature-gate";
import { RESULT_TONE, type SkillTestResult } from "@/modules/skill-test-records/labels";
import { publicTestRecordByVerificationCode } from "@/modules/skill-test-records/queries";

const RESULT_ICON: Record<SkillTestResult, typeof CircleCheck> = { accepted: CircleCheck, rejected: CircleX, not_done: CircleMinus };

/**
 * Test details on the public certificate check (/verify-certificate/[code]), below the result: the printed facts of a
 * trade test certificate's test record (never photos, notes, scores or inspector names). Renders nothing while
 * site.test_record_check is off, or when the code has no trade test record marked to print. The page has already
 * rate limited the request and found the certificate.
 */
export async function TestRecordCheck({ code, locale }: { code: string; locale: string }) {
  if (await featureOff("site.test_record_check")) return null;
  const record = await publicTestRecordByVerificationCode(code);
  if (!record) return null;
  const t = await getT("worker-test-record");
  const fmtLocale = intlLocale(locale);
  const mm = (v: number | null) => (v == null ? null : t("mm", { value: Number(v.toFixed(2)) }));

  return (
    <section aria-labelledby="test-record-title" data-testid="test-record-check" className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-start gap-3 border-b border-border bg-surface-subtle p-5">
        <ClipboardList aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-navy" />
        <div className="min-w-0">
          <h2 id="test-record-title" className="font-heading text-lg font-semibold text-navy">
            {t("title")}
          </h2>
          <p className="mt-1 text-sm text-foreground/80">{record.procedureReference ? t("labelWithRef", { ref: record.procedureReference }) : t("label")}</p>
        </div>
      </div>
      <div className="space-y-5 p-5">
        <KeyValueList
          columns={2}
          emptyText={t("notRecorded")}
          items={[
            { key: "trade", label: t("trade"), value: record.trade },
            { key: "assessment", label: t("assessment"), value: <span className="font-mono">{record.assessmentCode}</span> },
            { key: "process", label: t("process"), value: record.process },
            { key: "position", label: t("position"), value: record.position },
            { key: "procedure", label: t("procedure"), value: record.procedureReference },
            { key: "coupon", label: t("coupon"), value: record.couponNumber },
            { key: "material", label: t("material"), value: record.baseMaterial },
            { key: "thickness", label: t("thickness"), value: mm(record.thicknessMm) },
            { key: "diameter", label: t("diameter"), value: record.pipeDiameterMm != null ? mm(record.pipeDiameterMm) : t("plate") },
            { key: "filler", label: t("filler"), value: record.fillerMaterial },
            { key: "inspected", label: t("inspectedOn"), value: record.inspectedOn ? <DateText value={record.inspectedOn} dateOnly locale={fmtLocale} /> : null },
          ]}
        />

        {record.checks.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <caption className="mb-2 text-left font-heading text-base font-semibold text-navy">{t("checks.title")}</caption>
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {t("checks.check")}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {t("checks.result")}
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    {t("checks.report")}
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    {t("checks.date")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {record.checks.map((c, i) => {
                  const Icon = RESULT_ICON[c.result];
                  const date = c.inspectedOn ?? record.inspectedOn;
                  return (
                    <tr key={i} className="border-b border-border last:border-0">
                      <th scope="row" className="py-2 pr-3 font-medium text-foreground">
                        {c.method === "other" && c.methodOther ? c.methodOther : t(`method.${c.method}`)}
                      </th>
                      <td className="py-2 pr-3">
                        <StatusBadge size="sm" tone={RESULT_TONE[c.result]} icon={<Icon aria-hidden="true" />}>
                          {t(`result.${c.result}`)}
                        </StatusBadge>
                      </td>
                      <td className="py-2 pr-3 text-foreground/80">{c.reportNumber ?? "—"}</td>
                      <td className="py-2 text-foreground/80">{date ? <DateText value={date} dateOnly locale={fmtLocale} /> : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        <p className="rounded-lg bg-surface-subtle p-3 text-sm text-foreground/80">{t("disclaimer")}</p>
      </div>
    </section>
  );
}
