import { ActionForm } from "@/components/admin/action-form";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addShortlistPeopleFormAction } from "@/modules/employer-shortlists/actions";
import { MAX_ITEMS, SHORTLIST_LIMITS } from "@/modules/employer-shortlists/constants";
import type { PickerPerson } from "@/modules/employer-shortlists/queries";
import { CV_SUBMISSION_STATUS_LABELS } from "@/modules/operations/cv-submission-schemas";

type Props = {
  shortlistId: string;
  /** CV matches (best first); null while ops.cv_matching is off. */
  matches: PickerPerson[] | null;
  results: PickerPerson[];
  q: string | undefined;
  /** People already on the shortlist. */
  count: number;
};

/**
 * Add people: tick CV matches for the requirement or CV search results. The search is a plain GET form (?q=), so it
 * works before the page is interactive; the add form posts `people[]` ("cv:<id>" / "profile:<id>").
 */
export function CandidatePicker({ shortlistId, matches, results, q, count }: Props) {
  const room = MAX_ITEMS - count;
  return (
    <div className="space-y-5" data-testid="shortlist-picker">
      <form method="get" role="search" className="flex flex-wrap items-end gap-2">
        <div className="grid min-w-64 flex-1 gap-1.5">
          <Label htmlFor="shortlist-search">Search CVs by name, reference or trade</Label>
          <Input id="shortlist-search" name="q" type="search" defaultValue={q ?? ""} maxLength={SHORTLIST_LIMITS.search} data-testid="shortlist-search" />
        </div>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>

      {room <= 0 ? (
        <p className="text-sm text-muted-foreground">This shortlist has {MAX_ITEMS} people, the most it can hold. Make a new shortlist for more.</p>
      ) : (
        <ActionForm action={addShortlistPeopleFormAction} hidden={{ shortlistId }} submitLabel="Add the ticked people" pendingLabel="Adding…" resetOnSuccess testId="shortlist-add-form">
          <p className="text-sm text-muted-foreground">
            Room for {room} more {room === 1 ? "person" : "people"}. Then confirm that each one agreed to be shown to this employer.
          </p>
          {q ? <PeopleGroup legend={`Search results for "${q}"`} people={results} prefix="search" empty="No CVs found. Try a name, a VSG-CV reference or a trade." /> : null}
          {matches === null ? (
            <p className="text-sm text-muted-foreground">CV matching is switched off, so only the search works.</p>
          ) : (
            <PeopleGroup legend="CV matches for this requirement" people={matches} prefix="match" empty="No more matches. Search for a CV above." />
          )}
        </ActionForm>
      )}
    </div>
  );
}

function PeopleGroup({ legend, people, prefix, empty }: { legend: string; people: PickerPerson[]; prefix: string; empty: string }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium text-foreground">{legend}</legend>
      {people.length ? (
        <ul className="max-h-96 divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {people.map((p) => {
            const id = `${prefix}-${p.key}`;
            return (
              <li key={p.key} className="flex items-start gap-3 px-3 py-2.5">
                <Checkbox id={id} name="people[]" value={p.key} className="mt-0.5" data-testid={`shortlist-pick-${p.key}`} />
                <Label htmlFor={id} className="grid gap-0.5 font-normal">
                  <span className="font-medium text-foreground">
                    {p.name}
                    {p.code ? <span className="text-muted-foreground"> · {p.code}</span> : null}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {[p.kind === "profile" ? "Candidate profile" : "CV", p.trade, p.experienceYears !== null ? `${p.experienceYears} years` : null, p.status ? CV_SUBMISSION_STATUS_LABELS[p.status] : null, p.detail]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </Label>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </fieldset>
  );
}
