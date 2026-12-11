"use client";

import { PenLine } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { ScoreSheetForm, type ScoreFormPerson } from "@/components/interview-scores/score-sheet-form";
import { ResponsiveDialog } from "@/components/shared/responsive-dialog";
import { Button } from "@/components/ui/button";
import type { InterviewScoreCriterion } from "@/db/schema/interview-scores";
import { saveStaffScoreAction } from "@/modules/interview-scores/actions";
import { candidateLabel } from "@/modules/interview-scores/rules";

/**
 * Type in one person's paper score sheet (saved as "typed in by staff"; the name field takes the interviewer written on
 * the sheet). The dialog closes on save, so the success shows as a toast.
 */
export function StaffScoreDialog({ sheetId, criteria, person }: { sheetId: string; criteria: readonly InterviewScoreCriterion[]; person: ScoreFormPerson }) {
  const [open, setOpen] = useState(false);
  const saved = useCallback((message: string | undefined) => {
    toast.success(message ?? "Saved.");
    setOpen(false);
  }, []);
  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={setOpen}
      size="lg"
      title={`${candidateLabel(person.number)}: ${person.name}`}
      description="Type in the scores from the paper sheet. Write the interviewer's name as it is on the sheet."
      trigger={
        <Button type="button" variant="ghost" size="sm" data-testid="staff-score-open">
          <PenLine aria-hidden="true" />
          {person.scoredAt ? "Edit scores" : "Type in scores"}
          <span className="sr-only"> for {candidateLabel(person.number)}</span>
        </Button>
      }
    >
      <ScoreSheetForm action={saveStaffScoreAction} hidden={{ sheetId }} criteria={criteria} person={person} nameRequired={false} paperSheet onSaved={saved} />
    </ResponsiveDialog>
  );
}
