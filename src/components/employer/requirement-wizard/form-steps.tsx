"use client";

import { useState } from "react";

import { FileUpload } from "@/components/files";
import { FormField } from "@/components/shared/form";
import { CountrySelect, SearchableSelect, SimpleSelect } from "@/components/shared/selects";
import { TagInput } from "@/components/shared/tag-input";
import type { SelectOption } from "@/components/shared/types";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { FieldErrors } from "@/lib/actions";
import type { FileSummary } from "@/modules/files/types";
import { REQUIREMENT_BENEFIT_OPTIONS, REQUIREMENT_INTERVIEW_METHOD_LABELS, REQUIREMENT_KIND_LABELS, REQUIREMENT_URGENCY_LABELS } from "@/modules/operations/constants";

import type { RequirementFormDefaults } from "../requirement-form";
import type { RequirementLineDraft } from "../requirement-lines-data";
import { TradeBasicsFields, TradePayFields, TradeWorkersFields } from "./line-fields";
import type { WizardStepId } from "./steps";
import { CheckOption, StepPanel } from "./wizard-parts";

const opts = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));
const SUGGESTED: readonly string[] = REQUIREMENT_BENEFIT_OPTIONS.map((b) => b.value);

export type WizardOptions = { countries: SelectOption[]; industries: SelectOption[]; categories: SelectOption[]; currencies: SelectOption[] };

/** Steps 1 to 8 of the guided form. Every field stays mounted; only the current step is visible. */
export function WizardFormSteps({
  current,
  defaults,
  errors,
  options,
  lines,
  onLineChange,
  onAddLine,
  onRemoveLine,
  organizationId,
  attachments,
  onFilesChange,
  onUploadingChange,
  agency,
}: {
  current: WizardStepId;
  defaults: RequirementFormDefaults;
  errors: FieldErrors;
  options: WizardOptions;
  lines: RequirementLineDraft[];
  onLineChange: (key: string, patch: Partial<RequirementLineDraft>) => void;
  onAddLine: () => void;
  onRemoveLine: (key: string) => void;
  organizationId: string;
  attachments: FileSummary[];
  onFilesChange: (files: FileSummary[]) => void;
  onUploadingChange: (uploading: boolean) => void;
  agency: boolean;
}) {
  const [assessment, setAssessment] = useState(Boolean(defaults.assessmentRequired));
  const otherBenefits = (defaults.benefits ?? []).filter((b) => !SUGGESTED.includes(b));
  const err = (name: string) => errors[name];

  return (
    <>
      <StepPanel id="job" active={current === "job"}>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Requirement title" name="title" required errors={err("title")} className="sm:col-span-2" hint="For example Shutdown crew for refinery maintenance, Jubail.">
            <Input defaultValue={defaults.title} maxLength={200} />
          </FormField>
          <FormField label="Type of requirement" name="kind" errors={err("kind")}>
            <SimpleSelect options={opts(REQUIREMENT_KIND_LABELS)} defaultValue={defaults.kind ?? "bulk"} />
          </FormField>
          <FormField label="Industry" name="industryId" optional errors={err("industryId")}>
            <SearchableSelect options={options.industries} defaultValue={defaults.industryId} placeholder="Choose an industry" allowClear />
          </FormField>
        </div>
        <FormField label="Description" name="description" optional errors={err("description")} hint={agency ? "Your client, the project and the site." : "The project, the site and anything candidates should know."}>
          <Textarea defaultValue={defaults.description} rows={3} maxLength={10000} />
        </FormField>
        <div className="space-y-1">
          <h3 className="font-heading text-base font-semibold text-foreground">Trades</h3>
          <p className="text-sm text-muted-foreground">Add one trade per role. You give the number of workers and the salary in the next steps.</p>
        </div>
        <TradeBasicsFields lines={lines} errors={errors} onChange={onLineChange} categories={options.categories} onAdd={onAddLine} onRemove={onRemoveLine} />
      </StepPanel>

      <StepPanel id="workers" active={current === "workers"}>
        <TradeWorkersFields lines={lines} errors={errors} onChange={onLineChange} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Joining by" name="joiningBy" optional errors={err("joiningBy")} hint="When people need to start or travel.">
            <Input type="date" defaultValue={defaults.joiningBy} />
          </FormField>
          <FormField label="Urgency" name="urgency" errors={err("urgency")}>
            <SimpleSelect options={opts(REQUIREMENT_URGENCY_LABELS)} defaultValue={defaults.urgency ?? "normal"} />
          </FormField>
        </div>
      </StepPanel>

      <StepPanel id="place" active={current === "place"}>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Country of work" name="countryCode" optional errors={err("countryCode")}>
            {(field) => <CountrySelect {...field} options={options.countries} defaultValue={defaults.countryCode} placeholder="Choose a country" allowClear />}
          </FormField>
          <FormField label="Cities or work sites" name="locations" optional errors={err("locations")} hint="For example Jubail and Dammam.">
            <Input defaultValue={defaults.locations} maxLength={500} />
          </FormField>
        </div>
      </StepPanel>

      <StepPanel id="pay" active={current === "pay"}>
        <TradePayFields lines={lines} errors={errors} onChange={onLineChange} currencies={options.currencies} />
        <fieldset className="space-y-3">
          <legend className="font-heading text-base font-semibold text-foreground">Benefits you provide</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {REQUIREMENT_BENEFIT_OPTIONS.map((b) => (
              <CheckOption key={b.value} name="benefits[]" value={b.value} label={b.label} defaultChecked={defaults.benefits?.includes(b.value)} />
            ))}
          </div>
          <FormField label="Other benefits" name="benefits" optional errors={err("benefits")} hint="Press Enter after each one.">
            {(field) => <TagInput {...field} name="benefits" defaultValue={otherBenefits} maxTags={14} maxLength={80} placeholder="Add a benefit" />}
          </FormField>
        </fieldset>
      </StepPanel>

      <StepPanel id="living" active={current === "living"}>
        <fieldset className="space-y-3">
          <legend className="font-heading text-base font-semibold text-foreground">Provided by the employer</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            <CheckOption name="accommodationProvided" label="Accommodation" defaultChecked={defaults.accommodationProvided} />
            <CheckOption name="foodProvided" label="Food" defaultChecked={defaults.foodProvided} />
            <CheckOption name="transportProvided" label="Transport to work" defaultChecked={defaults.transportProvided} />
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Working hours" name="workingHours" optional errors={err("workingHours")}>
            <Input defaultValue={defaults.workingHours} maxLength={300} placeholder="8 hours a day, 6 days a week" />
          </FormField>
          <FormField label="Languages" name="languageRequirements" optional errors={err("languageRequirements")}>
            <Input defaultValue={defaults.languageRequirements} maxLength={500} placeholder="Basic English, Hindi" />
          </FormField>
        </div>
      </StepPanel>

      <StepPanel id="contract" active={current === "contract"}>
        <FormField label="Contract length (months)" name="contractDurationMonths" optional errors={err("contractDurationMonths")} hint="For example 24 for a two-year contract." className="max-w-xs">
          <Input type="number" inputMode="numeric" min={1} max={600} defaultValue={defaults.contractDurationMonths} className="tabular-nums" />
        </FormField>
      </StepPanel>

      <StepPanel id="interview" active={current === "interview"}>
        <p className="rounded-xl bg-surface-subtle px-4 py-3 text-sm text-foreground">Interviews and trade tests for your requirement are paid by you or Venkat Sai, never by candidates.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="How you want to interview" name="interviewMethod" optional errors={err("interviewMethod")}>
            <SimpleSelect options={opts(REQUIREMENT_INTERVIEW_METHOD_LABELS)} defaultValue={defaults.interviewMethod} placeholder="Choose a method" allowClear />
          </FormField>
          <FormField label="Preferred dates and venue" name="interviewDetails" optional errors={err("interviewDetails")}>
            <Input defaultValue={defaults.interviewDetails} maxLength={2000} />
          </FormField>
        </div>
        <CheckOption name="assessmentRequired" label="A trade test or skill assessment is needed" checked={assessment} onChange={setAssessment} />
        {/* Kept mounted (typed details survive switching the box off and on) but disabled, so it is not posted while unticked. */}
        <fieldset hidden={!assessment} disabled={!assessment}>
          <FormField label="Trade test details" name="assessmentDetails" optional errors={err("assessmentDetails")} hint="For example practical welding test, 6G position. Venkat Sai assessments are not accredited certifications.">
            <Textarea defaultValue={defaults.assessmentDetails} rows={2} maxLength={2000} />
          </FormField>
        </fieldset>
      </StepPanel>

      <StepPanel id="documents" active={current === "documents"}>
        <FormField label="Documents candidates need" name="documentationRequirements" optional errors={err("documentationRequirements")} hint="For example passport valid two years or more, experience letters, police clearance.">
          <Textarea defaultValue={defaults.documentationRequirements} rows={3} maxLength={2000} />
        </FormField>
        <FileUpload
          purpose="org_document"
          name="attachmentFileIds"
          organizationId={organizationId}
          multiple
          maxFiles={10}
          label="Your files (optional)"
          description="Demand letter, job descriptions or drawings. PDF or images, up to 10 files."
          defaultFiles={attachments}
          onChange={onFilesChange}
          onUploadingChange={onUploadingChange}
        />
        <fieldset className="space-y-3">
          <legend className="font-heading text-base font-semibold text-foreground">Contact for this requirement</legend>
          <p className="text-sm text-muted-foreground">Leave empty to use your own account details.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Contact person" name="contactName" optional errors={err("contactName")}>
              <Input defaultValue={defaults.contactName} maxLength={120} autoComplete="name" />
            </FormField>
            <FormField label="Designation" name="contactDesignation" optional errors={err("contactDesignation")}>
              <Input defaultValue={defaults.contactDesignation} maxLength={120} autoComplete="organization-title" />
            </FormField>
            <FormField label="Email" name="contactEmail" optional errors={err("contactEmail")}>
              <Input type="email" defaultValue={defaults.contactEmail} maxLength={254} autoComplete="email" />
            </FormField>
            <FormField label="Phone" name="contactPhone" optional errors={err("contactPhone")}>
              <Input type="tel" defaultValue={defaults.contactPhone} maxLength={24} autoComplete="tel" />
            </FormField>
          </div>
        </fieldset>
      </StepPanel>
    </>
  );
}
