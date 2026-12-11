import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PrintableSheets } from "@/components/interview-scores/printable-sheets";
import { sp as pick, type SearchParams } from "@/lib/http";
import { logDataAccess } from "@/modules/audit";
import { requireStaff } from "@/modules/identity/authz";
import { SCORES_FEATURES, SCORES_PERMISSION, scoresAdminPath } from "@/modules/interview-scores/constants";
import { getSheetForSlot } from "@/modules/interview-scores/queries";
import { employerPeople } from "@/modules/interview-scores/view";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Interview score sheets (print)" };

/**
 * Printable score sheets of one interview day for staff: blank (?blank=1, names printed, plus spare sheets) to hand to
 * the panel, or filled with the saved scores (each person's print is logged). Only the people the employer may see.
 */
export default async function SlotScoresPrintPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff(SCORES_PERMISSION);
  await requireFeature(...SCORES_FEATURES);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const page = await getSheetForSlot(ctx, id);
  if (!page?.view) notFound();
  const { view } = page;
  const blank = pick(sp, "blank") === "1";
  const people = employerPeople(view);
  if (!blank) {
    const byId = new Map(view.people.map((p) => [p.id, p]));
    for (const p of people) {
      const person = byId.get(p.id)!;
      await logDataAccess({
        actorUserId: ctx.user.id,
        subjectType: "slot_booking",
        subjectId: person.bookingId,
        subjectUserId: person.bookingUserId,
        dataCategory: "profile",
        accessType: "download",
        reason: "Interview score sheets (printed)",
        metadata: { sheetId: view.sheet.id, slotId: view.slot.id, number: person.number },
      });
    }
  }
  return <PrintableSheets slot={view.slot} criteria={view.criteria} people={people} blank={blank} back={{ href: scoresAdminPath(view.slot.id), label: "Back to the score sheets" }} />;
}
