import { CircleCheck, CircleMinus, CircleX, Printer } from "lucide-react";
import Link from "next/link";

import { ActionDialog } from "@/components/admin/action-dialog";
import { FileLink } from "@/components/files";
import { DataTable } from "@/components/shared/data-table";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { formatMm, methodName, RESULT_LABELS, RESULT_TONE, TEST_RECORD_FEATURE, TEST_RECORD_LIMITS, TEST_RECORD_PERMISSION, testRecordLabel, type SkillTestResult } from "@/modules/skill-test-records/labels";
import { getTestRecord, type TestInspectionRow } from "@/modules/skill-test-records/queries";

import { TestRecordForm } from "./test-record-form";

const RESULT_ICON: Record<SkillTestResult, typeof CircleCheck> = { accepted: CircleCheck, rejected: CircleX, not_done: CircleMinus };

/**
 * "Test record" card on /admin/assessments/[id] (main column, above the result form): the test piece, each check
 * with its result, photos and what prints on the certificate. Process, position and the procedure reference stay on
 * the assessment and are only quoted here. Renders nothing while assessments.test_records is off or without
 * recruitment.assessments / recruitment.view; editing needs recruitment.assessments and an assessment that is not
 * cancelled.
 */
export async function AssessmentTestRecordCard({ staff, assessmentId }: { staff: StaffContext; assessmentId: string }) {
  if (!staffCan(staff, [TEST_RECORD_PERMISSION, "recruitment.view"], "any")) return null;
  const on = await enabledFeatures();
  if (!on.has(TEST_RECORD_FEATURE)) return null;
  const view = await getTestRecord(staff, assessmentId);
  if (!view) return null;
  const { assessment: a, record, inspections, photos, approvedCertificates } = view;
  const canEdit = staffCan(staff, TEST_RECORD_PERMISSION) && a.status !== "cancelled";
  // The certificate page (/admin/documents/[id]) needs training.certificates; others see the number without a link.
  const canOpenDocuments = staffCan(staff, "training.certificates");
  const printOn = on.has("assessments.test_record_print");
  const photoPrintOn = on.has("assessments.test_record_photo_print");
  const maxPhotos = canEdit ? Math.min(Math.max(Number(await getSetting("test_records.max_photos")) || 6, 1), TEST_RECORD_LIMITS.photosHard) : 0;

  const fromAssessment = [
    a.process ? `Process ${a.process}` : null,
    a.position ? `Position ${a.position}` : null,
    a.standardReference ? `Procedure reference ${a.standardReference}` : null,
    a.materialDetails ? `Material ${a.materialDetails}` : null,
  ].filter(Boolean);

  const editor = canEdit ? (
    <ActionDialog
      title={record ? "Edit the test record" : "Add a test record"}
      description={testRecordLabel(a.standardReference)}
      size="lg"
      trigger={
        <Button size="sm" variant={record ? "outline" : "default"}>
          {record ? "Edit test record" : "Add test record"}
        </Button>
      }
    >
      <TestRecordForm
        assessmentId={a.id}
        maxPhotos={maxPhotos}
        photoPrintOn={printOn && photoPrintOn}
        photos={photos}
        defaults={{
          couponNumber: record?.couponNumber ?? null,
          baseMaterial: record?.baseMaterial ?? null,
          thicknessMm: record?.thicknessMm ?? null,
          pipeDiameterMm: record?.pipeDiameterMm ?? null,
          fillerMaterial: record?.fillerMaterial ?? null,
          inspectorName: record ? record.inspectorName : a.assessorName,
          inspectedOn: record?.inspectedOn ?? null,
          printOnCertificate: record?.printOnCertificate ?? true,
          printPhotoFileId: record?.printPhotoFileId ?? null,
          internalNotes: record?.internalNotes ?? null,
        }}
        checks={inspections.map((i) => ({
          method: i.method,
          methodOther: i.methodOther ?? "",
          result: i.result,
          reportNumber: i.reportNumber ?? "",
          inspectorName: i.inspectorName ?? "",
          inspectedOn: i.inspectedOn ?? "",
          remarks: i.remarks ?? "",
        }))}
      />
    </ActionDialog>
  ) : null;

  return (
    <SectionCard title="Test record" description="The test piece and each check on it, as recorded at the test. Staff only, except what prints on the certificate." action={editor}>
      <div className="space-y-5" data-testid="test-record-card">
        {fromAssessment.length ? <p className="text-sm text-muted-foreground">From the assessment: {fromAssessment.join(" · ")}</p> : null}

        {!record ? (
          <p className="text-sm text-muted-foreground">{canEdit ? "No test record yet. Add the coupon number, material, each check with its result and photos of the piece." : "No test record yet."}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <StatusBadge size="sm" tone={record.printOnCertificate && printOn ? "info" : "neutral"} icon={<Printer aria-hidden="true" />}>
                {record.printOnCertificate ? (printOn ? "Prints on the certificate" : "Marked to print (printing is off)") : "Not printed"}
              </StatusBadge>
              {record.printOnCertificate && printOn && approvedCertificates.length ? (
                <span className="text-muted-foreground">
                  Page 2 of{" "}
                  {approvedCertificates.map((c, i) => (
                    <span key={c.id}>
                      {i ? ", " : ""}
                      {canOpenDocuments ? (
                        <Link href={`/admin/documents/${c.id}`} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                          {c.code}
                        </Link>
                      ) : (
                        <span className="font-medium text-foreground">{c.code}</span>
                      )}
                    </span>
                  ))}
                  . Changes show on its next download and on the public check.
                </span>
              ) : null}
            </div>

            <KeyValueList
              columns={3}
              items={[
                { label: "Coupon number", value: record.couponNumber },
                { label: "Base material", value: record.baseMaterial },
                { label: "Thickness", value: formatMm(record.thicknessMm) },
                { label: "Pipe diameter", value: record.pipeDiameterMm != null ? formatMm(record.pipeDiameterMm) : "Plate" },
                { label: "Filler / electrode", value: record.fillerMaterial },
                { label: "Inspector", value: record.inspectorName },
                { label: "Inspected on", value: record.inspectedOn ? <DateText value={record.inspectedOn} dateOnly /> : null },
                {
                  label: "Last saved",
                  value: (
                    <>
                      <DateText value={record.updatedAt} mode="datetime" />
                      {record.updatedByName ? ` by ${record.updatedByName}` : ""}
                    </>
                  ),
                },
              ]}
            />

            {inspections.length ? (
              <DataTable<TestInspectionRow>
                caption="Checks on the test piece"
                rows={inspections}
                getRowId={(i) => i.id}
                columns={[
                  { id: "check", header: "Check", primary: true, cell: (i) => <span className="font-medium text-foreground">{methodName(i.method, i.methodOther)}</span> },
                  {
                    id: "result",
                    header: "Result",
                    cell: (i) => {
                      const Icon = RESULT_ICON[i.result];
                      return (
                        <StatusBadge size="sm" tone={RESULT_TONE[i.result]} icon={<Icon aria-hidden="true" />}>
                          {RESULT_LABELS[i.result]}
                        </StatusBadge>
                      );
                    },
                  },
                  { id: "report", header: "Report No", cell: (i) => i.reportNumber ?? "—" },
                  { id: "inspector", header: "Inspector", cell: (i) => i.inspectorName ?? record.inspectorName ?? "—" },
                  { id: "date", header: "Date", cell: (i) => <DateText value={i.inspectedOn ?? record.inspectedOn} dateOnly fallback="—" /> },
                  { id: "remarks", header: "Remarks", cell: (i) => i.remarks ?? "—" },
                ]}
              />
            ) : (
              <p className="text-sm text-muted-foreground">No checks recorded.</p>
            )}

            {photos.length ? (
              <div>
                <h3 className="mb-2 text-sm font-medium text-foreground">Photos (staff only)</h3>
                <ul className="space-y-2">
                  {photos.map((f) => (
                    <li key={f.id} className="flex flex-wrap items-center gap-2">
                      <FileLink file={f} showMeta />
                      {f.id === record.printPhotoFileId ? (
                        <StatusBadge size="sm" tone={printOn && photoPrintOn ? "info" : "neutral"}>
                          {printOn && photoPrintOn ? "Printed" : "Chosen to print (photo printing is off)"}
                        </StatusBadge>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {record.internalNotes ? <KeyValueList items={[{ label: "Internal notes (staff only)", value: record.internalNotes, fullWidth: true }]} /> : null}
          </>
        )}
      </div>
    </SectionCard>
  );
}
