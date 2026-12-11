import type { ReactNode } from "react";

import { SectionCard } from "@/components/shared/section-card";
import { SearchableSelect, SimpleSelect } from "@/components/shared/selects";
import type { SelectOption } from "@/components/shared/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { PickerOptions } from "@/modules/whatsapp-batches/queries";
import { NEW_BATCH_PATH } from "@/modules/whatsapp-batches/rules";

function PickerForm({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <SectionCard title={title} description={description} headingLevel="h2">
      <form action={NEW_BATCH_PATH} method="get" className="flex flex-col gap-3">
        {children}
        <div>
          <Button type="submit" size="sm" className="min-h-11 md:min-h-7">
            Choose people
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

function FieldLabel({ id, children }: { id: string; children: ReactNode }) {
  return (
    <Label htmlFor={id}>
      {children}
    </Label>
  );
}

function AllCheckbox({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <Checkbox id={id} name="all" value="1" />
      <Label htmlFor={id} className="font-normal">
        {children}
      </Label>
    </div>
  );
}

/**
 * "Who is this batch for?" on /admin/whatsapp/new without ?from. Plain GET forms: each one reloads the page with
 * ?from=<kind>:<id>. Every list is there only when the staff member may see that source.
 */
export function SourcePicker({ options, countries }: { options: PickerOptions; countries: SelectOption[] }) {
  return (
    <div className="space-y-6" data-testid="whatsapp-source-picker">
      <div className="grid gap-6 lg:grid-cols-2">
        {options.requirements ? (
          <PickerForm title="Matches for a requirement" description="People whose CV or profile matches an open requirement, returning workers first.">
            <FieldLabel id="pick-requirement">Requirement</FieldLabel>
            <SearchableSelect
              id="pick-requirement"
              name="from"
              required
              options={options.requirements.map((r) => ({ value: `requirement:${r.value}`, label: r.label }))}
              placeholder={options.requirements.length ? "Choose a requirement" : "No open requirements"}
              disabled={!options.requirements.length}
            />
          </PickerForm>
        ) : null}
        {options.slots ? (
          <PickerForm title="People booked on a slot" description="Interview days and trade tests in the next 60 days.">
            <FieldLabel id="pick-slot">Slot</FieldLabel>
            <SearchableSelect
              id="pick-slot"
              name="from"
              required
              options={options.slots.map((s) => ({ value: `slot:${s.value}`, label: s.label }))}
              placeholder={options.slots.length ? "Choose a slot" : "No upcoming slots"}
              disabled={!options.slots.length}
            />
            <AllCheckbox id="pick-slot-all">Also people marked as attended or did not come</AllCheckbox>
          </PickerForm>
        ) : null}
        {options.returningOn ? (
          <PickerForm title="Returning workers" description="Workers we placed abroad who are back and looking for work.">
            <input type="hidden" name="from" value="returning" />
            <FieldLabel id="pick-returning">Wanted country</FieldLabel>
            <SimpleSelect id="pick-returning" name="country" options={countries} placeholder="Any wanted country" allowClear clearLabel="Any wanted country" />
          </PickerForm>
        ) : null}
        <PickerForm title="Follow up an earlier batch" description="The people we sent an earlier batch to, with its values.">
          <FieldLabel id="pick-batch">Earlier batch</FieldLabel>
          <SearchableSelect
            id="pick-batch"
            name="from"
            required
            options={options.batches.map((b) => ({ value: `batch:${b.value}`, label: b.label }))}
            placeholder={options.batches.length ? "Choose a batch" : "No batches yet"}
            disabled={!options.batches.length}
          />
          <AllCheckbox id="pick-batch-all">Everyone in that batch, not only people we sent it to</AllCheckbox>
        </PickerForm>
      </div>
      <p className="text-sm text-muted-foreground">
        You can also start a batch from a poster&apos;s matches, a shortlist page, the Applicants list (with its filters) or one CV page.
      </p>
    </div>
  );
}
