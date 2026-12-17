"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { Callout } from "@/components/shared/callout";
import { FormErrorAlert, SubmitButton, useActionToast } from "@/components/shared/form";
import { Button } from "@/components/ui/button";
import type { ActionResult, ActionState, FieldErrors } from "@/lib/actions";
import { track } from "@/modules/analytics/client";
import type { FileSummary } from "@/modules/files/types";
import { submitEmployerRequirementAction, updateEmployerRequirementAction } from "@/modules/operations/actions";

import type { RequirementFormDefaults } from "../requirement-form";
import { emptyLine, serializeLines, type RequirementLineDraft } from "../requirement-lines-data";
import { useEmployerForm } from "../use-form-action";
import { WizardFormSteps, type WizardOptions } from "./form-steps";
import { ReviewSummary } from "./review-step";
import { errorLabels, errorsOfStep, firstStepWithErrors, readFormValues, STEP_INDEX, stepOfErrorKey, validateAll, validateStep, WIZARD_STEPS, type FormStepId, type WizardStepId } from "./steps";
import { StepList, StepPanel } from "./wizard-parts";

type SaveResult = { id?: string; code?: string; status?: string };

/** The first save creates the requirement (as a draft or submitted); later saves update that draft (`id` is posted). */
async function saveRequirement(_prev: ActionState<SaveResult>, formData: FormData): Promise<ActionResult<SaveResult>> {
  return formData.get("id") ? updateEmployerRequirementAction(null, formData) : submitEmployerRequirementAction(null, formData);
}

const without = (errors: FieldErrors, step: WizardStepId): FieldErrors => Object.fromEntries(Object.entries(errors).filter(([key]) => stepOfErrorKey(key) !== step));

/**
 * Guided "Post a requirement" form (Employer Portal, switch `employer.guided_requirement`): one <form> in nine steps
 * with a review step. Each step is checked in the browser with the operations schemas before moving on; the existing
 * submit / update actions validate everything again and apply the verification and plan rules.
 */
export function RequirementWizard({
  requirementId,
  organizationId,
  defaults,
  attachments,
  options,
  defaultCurrency,
  submitBlockedReason,
  agency,
}: {
  requirementId?: string;
  organizationId: string;
  defaults: RequirementFormDefaults;
  attachments: FileSummary[];
  options: WizardOptions;
  defaultCurrency?: string;
  submitBlockedReason?: string | null;
  agency: boolean;
}) {
  const router = useRouter();
  const base = usePathname().startsWith("/agency") ? "/agency" : "/employer";
  const formRef = useRef<HTMLFormElement>(null);
  const started = useRef(false);
  const { state, pending, onSubmit } = useEmployerForm(saveRequirement);
  useActionToast(state);

  const [draftId, setDraftId] = useState(requirementId);
  const [step, setStep] = useState<WizardStepId>("job");
  const [furthest, setFurthest] = useState(requirementId ? STEP_INDEX.review : 0);
  const [lines, setLines] = useState<RequirementLineDraft[]>(() => (defaults.lines?.length ? defaults.lines : [emptyLine(defaultCurrency)]));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [files, setFiles] = useState(attachments);
  const [uploading, setUploading] = useState(false);
  const [clicked, setClicked] = useState<"draft" | "submit">("draft");
  const [focusRequest, setFocusRequest] = useState(0);
  const [handledState, setHandledState] = useState(state);

  // A new server result (adjusted during render): remember the new draft, or show the step of the first invalid field.
  if (state !== handledState) {
    setHandledState(state);
    if (state?.ok) {
      if (state.data?.id) setDraftId(state.data.id);
      setErrors({});
    } else if (state) {
      const fieldErrors = state.fieldErrors ?? {};
      setErrors(fieldErrors);
      const first = firstStepWithErrors(fieldErrors);
      if (first) {
        setStep(first);
        setFurthest((f) => Math.max(f, STEP_INDEX[first]));
      }
    }
  }

  const index = STEP_INDEX[step];
  const next = WIZARD_STEPS[index + 1];
  const previous = WIZARD_STEPS[index - 1];
  const errorSteps = useMemo(() => new Set(Object.keys(errors).map(stepOfErrorKey).filter((s): s is FormStepId => s !== null)), [errors]);
  const alertState = useMemo<ActionState<SaveResult>>(() => {
    const own = errorsOfStep(errors, step);
    if (Object.keys(own).length) return { ok: false, error: "Please correct the highlighted fields.", fieldErrors: own };
    return state && !state.ok && !Object.keys(state.fieldErrors ?? {}).length ? state : null;
  }, [errors, step, state]);

  // After a step change, focus the new step's heading (the error summary takes focus itself when there are errors).
  useEffect(() => {
    if (!focusRequest || alertState) return;
    formRef.current?.querySelector<HTMLElement>(`[data-step="${step}"] [data-step-heading]`)?.focus();
  }, [focusRequest, step, alertState]);

  const handledSave = useRef(state);
  useEffect(() => {
    if (state === handledSave.current) return;
    handledSave.current = state;
    if (!state?.ok || !draftId) return;
    if (clicked === "submit") {
      track("form_submitted", { formId: "employer_requirement" });
      router.push(`${base}/requirements/${draftId}`);
    } else {
      // Later saves update this draft; a reload continues it in steps.
      window.history.replaceState(null, "", `${base}/requirements/${draftId}/edit?form=steps`);
    }
  }, [state, clicked, draftId, base, router]);

  const snapshot = () => (formRef.current ? readFormValues(formRef.current) : {});

  const goTo = (target: WizardStepId) => {
    if (target === "review") setValues(snapshot());
    setStep(target);
    setFurthest((f) => Math.max(f, STEP_INDEX[target]));
    setFocusRequest((n) => n + 1);
  };

  /** Going forward checks the current step first; going back never does. */
  const leaveTo = (target: WizardStepId) => {
    if (step === "review" || STEP_INDEX[target] <= index) return goTo(target);
    const found = validateStep(step, snapshot(), lines);
    setErrors((prev) => ({ ...without(prev, step), ...found }));
    if (!Object.keys(found).length) goTo(target);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const asDraft = submitter instanceof HTMLButtonElement && submitter.name === "asDraft" && submitter.value === "true";
    if (!asDraft) {
      if (step !== "review") {
        event.preventDefault();
        if (next) leaveTo(next.id);
        return;
      }
      const all = validateAll(snapshot(), lines);
      const first = firstStepWithErrors(all);
      if (first) {
        event.preventDefault();
        setErrors(all);
        goTo(first);
        return;
      }
    }
    setClicked(asDraft ? "draft" : "submit");
    onSubmit(event);
  };

  // Enter in a field moves to the next step instead of saving (tag inputs and pickers handle their own Enter).
  const handleKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== "Enter" || event.defaultPrevented || event.nativeEvent.isComposing) return;
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || ["file", "button", "submit"].includes(target.type)) return;
    event.preventDefault();
    if (next && step !== "review") leaveTo(next.id);
  };

  const changeLine = useCallback((key: string, patch: Partial<RequirementLineDraft>) => setLines((cur) => cur.map((l) => (l.key === key ? { ...l, ...patch } : l))), []);
  const addLine = () => setLines((cur) => [...cur, emptyLine(cur.at(-1)?.salaryCurrency ?? defaultCurrency)]);
  const removeLine = (key: string) => setLines((cur) => cur.filter((l) => l.key !== key));
  const onePageHref = draftId ? `${base}/requirements/${draftId}/edit?form=full` : `${base}/requirements/new?form=full`;

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      onKeyDown={handleKeyDown}
      onFocus={() => {
        if (started.current) return;
        started.current = true;
        track("form_started", { formId: "employer_requirement" });
      }}
      noValidate
      className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]"
    >
      {draftId ? <input type="hidden" name="id" value={draftId} /> : null}
      <input type="hidden" name="lines:json" value={JSON.stringify(serializeLines(lines))} />

      <div className="space-y-4">
        <StepList current={step} furthest={furthest} withErrors={errorSteps} onSelect={leaveTo} />
        <p className="hidden text-xs text-muted-foreground lg:block">
          Prefer one page?{" "}
          <Link href={onePageHref} className="font-medium text-teal-strong underline underline-offset-4">
            Use the one-page form
          </Link>
          . Save a draft first to keep your changes.
        </p>
      </div>

      <div className="min-w-0 space-y-6">
        <FormErrorAlert state={alertState} fieldLabels={alertState && !alertState.ok ? errorLabels(alertState.fieldErrors ?? {}) : undefined} showSummary />

        <WizardFormSteps
          current={step}
          defaults={defaults}
          errors={errors}
          options={options}
          lines={lines}
          onLineChange={changeLine}
          onAddLine={addLine}
          onRemoveLine={removeLine}
          organizationId={organizationId}
          attachments={attachments}
          onFilesChange={setFiles}
          onUploadingChange={setUploading}
          agency={agency}
        />

        <StepPanel id="review" active={step === "review"}>
          {step === "review" ? <ReviewSummary values={values} lines={lines} files={files} options={options} onEdit={goTo} /> : null}
          {submitBlockedReason ? (
            <Callout tone="warning" title="You can save a draft, but not submit yet" action={{ label: "View plans", href: `${base}/billing` }}>
              {submitBlockedReason}
            </Callout>
          ) : (
            <p className="text-sm text-muted-foreground">
              Venkat Sai reviews your requirement and gets back to you. After submitting, ask your Venkat Sai contact for any change. We never charge candidates.
            </p>
          )}
        </StepPanel>

        <div className="sticky bottom-0 z-10 -mx-4 flex flex-col-reverse gap-3 border-t border-border bg-background/95 px-4 py-4 backdrop-blur sm:mx-0 sm:flex-row sm:items-center sm:rounded-2xl sm:border">
          {previous ? (
            <Button type="button" variant="ghost" onClick={() => goTo(previous.id)}>
              <ArrowLeft aria-hidden="true" /> Back
            </Button>
          ) : null}
          <div className="flex flex-col-reverse gap-3 sm:ml-auto sm:flex-row">
            <SubmitButton variant="outline" name="asDraft" value="true" pending={pending} indicator={clicked === "draft"} disabled={uploading} pendingLabel="Saving…">
              Save draft
            </SubmitButton>
            {next ? (
              <Button type="button" onClick={() => leaveTo(next.id)}>
                Next: {next.title} <ArrowRight aria-hidden="true" />
              </Button>
            ) : (
              <SubmitButton name="asDraft" value="false" pending={pending} indicator={clicked === "submit"} disabled={uploading || Boolean(submitBlockedReason)} pendingLabel="Submitting…">
                Submit to Venkat Sai
              </SubmitButton>
            )}
          </div>
        </div>
        <p className="text-xs text-muted-foreground lg:hidden">
          Prefer one page?{" "}
          <Link href={onePageHref} className="font-medium text-teal-strong underline underline-offset-4">
            Use the one-page form
          </Link>
          . Save a draft first to keep your changes.
        </p>
      </div>
    </form>
  );
}
