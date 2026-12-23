"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useId, useState } from "react";

import { useCloseActionDialog } from "@/components/admin/action-dialog";
import { FileUpload } from "@/components/files";
import { fieldErrorsFor, FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "@/lib/actions";
import type { FileSummary } from "@/modules/files/types";
import { saveTestRecordAction } from "@/modules/skill-test-records/actions";
import { METHOD_OPTIONS, RESULT_OPTIONS, SKILL_TEST_MAX_INSPECTIONS, SKILL_TEST_NOTE_MAX, SKILL_TEST_TEXT_MAX, TEST_RECORD_LIMITS, type SkillTestMethod, type SkillTestResult } from "@/modules/skill-test-records/labels";

export type CheckDraft = {
  key: string;
  method: SkillTestMethod;
  methodOther: string;
  result: SkillTestResult | "";
  reportNumber: string;
  inspectorName: string;
  inspectedOn: string;
  remarks: string;
};

export type TestRecordFormDefaults = {
  couponNumber: string | null;
  baseMaterial: string | null;
  thicknessMm: number | null;
  pipeDiameterMm: number | null;
  fillerMaterial: string | null;
  inspectorName: string | null;
  inspectedOn: string | null;
  printOnCertificate: boolean;
  printPhotoFileId: string | null;
  internalNotes: string | null;
};

type Props = {
  assessmentId: string;
  defaults: TestRecordFormDefaults;
  checks: Omit<CheckDraft, "key">[];
  photos: FileSummary[];
  /** test_records.max_photos */
  maxPhotos: number;
  /** Whether the chosen photo is printed (assessments.test_record_photo_print). */
  photoPrintOn: boolean;
};

let seq = 0;
const newKey = () => `check-${Date.now().toString(36)}-${(seq++).toString(36)}`;

/** Row errors from the action ("inspections.0.methodOther" → row 0, field methodOther). */
function rowErrors(state: ActionState<unknown>): { index: number | null; field: string | null; message: string }[] {
  if (!state || state.ok || !state.fieldErrors) return [];
  return Object.entries(state.fieldErrors)
    .filter(([key]) => key === "inspections" || key.startsWith("inspections."))
    .flatMap(([key, messages]) => {
      const [, index, field] = key.split(".");
      return messages.map((message) => ({ index: index !== undefined ? Number(index) : null, field: field ?? null, message }));
    });
}

const controlClass = "h-10 w-full rounded-md border border-input bg-white px-2 text-sm aria-invalid:border-danger";

/**
 * Add or edit an assessment's test record: the test piece, the checks on it (rows posted as `inspections:json`),
 * photos (private) and the one photo printed on the certificate. Closes its dialog and refreshes on success.
 */
export function TestRecordForm({ assessmentId, defaults, checks, photos, maxPhotos, photoPrintOn }: Props) {
  const id = useId();
  const router = useRouter();
  const closeDialog = useCloseActionDialog();
  const [state, formAction] = useActionState(saveTestRecordAction, null);
  const [rows, setRows] = useState<CheckDraft[]>(() => checks.map((c) => ({ ...c, key: newKey() })));
  const [files, setFiles] = useState<FileSummary[]>(photos);
  const [printPhoto, setPrintPhoto] = useState(defaults.printPhotoFileId ?? "");
  useActionToast(state, {
    onSuccess: () => {
      closeDialog?.();
      router.refresh();
    },
  });

  const errors = rowErrors(state);
  const has = (index: number, field: string) => errors.some((e) => e.index === index && e.field === field);
  const update = (key: string, patch: Partial<CheckDraft>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const payload = rows.map((r) => ({ method: r.method, methodOther: r.method === "other" ? r.methodOther : "", result: r.result, reportNumber: r.reportNumber, inspectorName: r.inspectorName, inspectedOn: r.inspectedOn, remarks: r.remarks }));
  const printChoice = files.some((f) => f.id === printPhoto) ? printPhoto : "";
  const photoErrors = fieldErrorsFor(state, "photoFileIds");

  return (
    <form
      action={formAction}
      data-failed={state && !state.ok ? "true" : undefined}
      onResetCapture={(event) => {
        if (event.currentTarget.dataset.failed === "true") keepFormValues(event);
      }}
      noValidate
      className="space-y-5"
      data-testid="test-record-form"
    >
      <FormErrorAlert state={state} />
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <input type="hidden" name="inspections:json" value={JSON.stringify(payload)} />

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-foreground">Test piece</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Coupon number" name="couponNumber" optional state={state} hint="As stamped or written on the piece.">
            <Input defaultValue={defaults.couponNumber ?? undefined} maxLength={SKILL_TEST_TEXT_MAX} />
          </FormField>
          <FormField label="Base material" name="baseMaterial" optional state={state} hint="For example: Carbon steel A106 Gr. B">
            <Input defaultValue={defaults.baseMaterial ?? undefined} maxLength={SKILL_TEST_TEXT_MAX} />
          </FormField>
          <FormField label="Thickness (mm)" name="thicknessMm" optional state={state}>
            <Input type="number" inputMode="decimal" min={0.01} max={TEST_RECORD_LIMITS.thicknessMm} step="0.01" defaultValue={defaults.thicknessMm ?? undefined} />
          </FormField>
          <FormField label="Pipe outside diameter (mm)" name="pipeDiameterMm" optional state={state} hint="Leave empty for a plate.">
            <Input type="number" inputMode="decimal" min={0.01} max={TEST_RECORD_LIMITS.pipeDiameterMm} step="0.01" defaultValue={defaults.pipeDiameterMm ?? undefined} />
          </FormField>
          <FormField label="Filler / electrode" name="fillerMaterial" optional state={state} hint="For example: ER70S-2 root, E7018 fill">
            <Input defaultValue={defaults.fillerMaterial ?? undefined} maxLength={SKILL_TEST_TEXT_MAX} />
          </FormField>
          <FormField label="Inspector" name="inspectorName" optional state={state} hint="Name as it should print.">
            <Input defaultValue={defaults.inspectorName ?? undefined} maxLength={SKILL_TEST_TEXT_MAX} />
          </FormField>
          <FormField label="Inspected on" name="inspectedOn" optional state={state}>
            <Input type="date" defaultValue={defaults.inspectedOn ?? undefined} />
          </FormField>
        </div>
      </fieldset>

      <fieldset className="space-y-3" data-testid="test-record-checks">
        <legend className="text-sm font-semibold text-foreground">Checks on the piece</legend>
        <p className="text-xs text-muted-foreground">One row per check, as the inspector recorded it. Use &quot;Not done&quot; for a planned check that was not carried out. Remarks print on the certificate.</p>
        {rows.length ? (
          <ol className="space-y-3">
            {rows.map((r, i) => {
              const p = `${id}-${r.key}`;
              return (
                <li key={r.key} className="space-y-3 rounded-lg border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-foreground">Check {i + 1}</h3>
                    <Button type="button" variant="ghost" size="icon" onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))} aria-label={`Remove check ${i + 1}`}>
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <label htmlFor={`${p}-method`} className="text-xs text-muted-foreground">
                        Check
                      </label>
                      <select id={`${p}-method`} value={r.method} onChange={(e) => update(r.key, { method: e.target.value as SkillTestMethod })} className={controlClass}>
                        {METHOD_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    {r.method === "other" ? (
                      <div className="space-y-1">
                        <label htmlFor={`${p}-other`} className="text-xs text-muted-foreground">
                          Name of the check
                        </label>
                        <input id={`${p}-other`} value={r.methodOther} maxLength={SKILL_TEST_TEXT_MAX} onChange={(e) => update(r.key, { methodOther: e.target.value })} className={controlClass} aria-invalid={has(i, "methodOther") || undefined} />
                      </div>
                    ) : null}
                    <div className="space-y-1">
                      <label htmlFor={`${p}-result`} className="text-xs text-muted-foreground">
                        Result
                      </label>
                      <select id={`${p}-result`} value={r.result} onChange={(e) => update(r.key, { result: e.target.value as CheckDraft["result"] })} className={controlClass} aria-invalid={has(i, "result") || undefined}>
                        <option value="">Choose</option>
                        {RESULT_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`${p}-report`} className="text-xs text-muted-foreground">
                        Report or film number
                      </label>
                      <input id={`${p}-report`} value={r.reportNumber} maxLength={SKILL_TEST_TEXT_MAX} onChange={(e) => update(r.key, { reportNumber: e.target.value })} className={controlClass} aria-invalid={has(i, "reportNumber") || undefined} />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`${p}-inspector`} className="text-xs text-muted-foreground">
                        Inspector, if different
                      </label>
                      <input id={`${p}-inspector`} value={r.inspectorName} maxLength={SKILL_TEST_TEXT_MAX} onChange={(e) => update(r.key, { inspectorName: e.target.value })} className={controlClass} aria-invalid={has(i, "inspectorName") || undefined} />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`${p}-date`} className="text-xs text-muted-foreground">
                        Date, if different
                      </label>
                      <input id={`${p}-date`} type="date" value={r.inspectedOn} onChange={(e) => update(r.key, { inspectedOn: e.target.value })} className={controlClass} aria-invalid={has(i, "inspectedOn") || undefined} />
                    </div>
                    <div className="space-y-1 sm:col-span-3">
                      <label htmlFor={`${p}-remarks`} className="text-xs text-muted-foreground">
                        Remarks
                      </label>
                      <input id={`${p}-remarks`} value={r.remarks} maxLength={TEST_RECORD_LIMITS.remarks} onChange={(e) => update(r.key, { remarks: e.target.value })} placeholder="For example: No open discontinuity over 3 mm" className={controlClass} aria-invalid={has(i, "remarks") || undefined} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">No checks yet.</p>
        )}
        {errors.length ? (
          <ul className="list-disc space-y-1 pl-5 text-sm font-medium text-danger-strong" data-testid="test-record-check-errors">
            {errors.map((e) => (
              <li key={`${e.index}-${e.field}-${e.message}`}>{e.index !== null ? `Check ${e.index + 1}: ${e.message}` : e.message}</li>
            ))}
          </ul>
        ) : null}
        {rows.length < SKILL_TEST_MAX_INSPECTIONS ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setRows((prev) => [...prev, { key: newKey(), method: prev.length ? "face_bend" : "visual", methodOther: "", result: "", reportNumber: "", inspectorName: "", inspectedOn: "", remarks: "" }])}>
            <Plus aria-hidden="true" />
            Add a check
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">Up to {SKILL_TEST_MAX_INSPECTIONS} checks.</p>
        )}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-foreground">Photos (staff only)</legend>
        <FileUpload
          purpose="candidate_document"
          name="photoFileIds"
          multiple
          maxFiles={maxPhotos}
          defaultFiles={photos}
          onChange={setFiles}
          label="Photos of the test piece"
          description={`Up to ${maxPhotos}. Photograph the test piece only (no faces or documents). JPEG or PNG photos can be printed.`}
          invalid={Boolean(photoErrors)}
          errorId={photoErrors ? `${id}-photo-errors` : undefined}
        />
        {photoErrors ? (
          <p id={`${id}-photo-errors`} className="text-sm font-medium text-danger-strong">
            {photoErrors.join(" ")}
          </p>
        ) : null}
        <FormField label="Photo printed on the certificate" name="printPhotoFileId" optional state={state} hint={photoPrintOn ? "Only this photo is printed. The others stay staff-only." : "Photo printing is switched off in Features, so no photo prints now."}>
          {(field) => (
            <select {...field} value={printChoice} onChange={(e) => setPrintPhoto(e.target.value)} className={controlClass}>
              <option value="">No photo</option>
              {files
                .filter((f) => f.mimeType === "image/jpeg" || f.mimeType === "image/png")
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
            </select>
          )}
        </FormField>
      </fieldset>

      <div className="flex items-start gap-2.5">
        <Checkbox id={`${id}-print`} name="printOnCertificate" value="true" defaultChecked={defaults.printOnCertificate} />
        <div className="grid gap-1">
          <Label htmlFor={`${id}-print`} className="font-normal">
            Print this record as page 2 of the trade test certificate
          </Label>
          <p className="text-xs text-muted-foreground">It says it is a Venkat Sai test result, not an outside certification. The public certificate check shows the same facts, never photos or notes.</p>
        </div>
      </div>

      <FormField label="Internal notes (staff only)" name="internalNotes" optional state={state} hint="Never printed or shown publicly.">
        <Textarea rows={3} maxLength={SKILL_TEST_NOTE_MAX} defaultValue={defaults.internalNotes ?? undefined} />
      </FormField>

      <SubmitButton pendingLabel="Saving…">Save test record</SubmitButton>
    </form>
  );
}
