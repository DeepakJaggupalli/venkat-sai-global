import { z } from "zod";

import { CV_DUPLICATE_DISMISS_REASON_MAX, CV_MERGE_NOTES_MAX } from "@/db/schema/cv-merges";
import { f } from "@/lib/validation";

/** Duplicate finder forms (client-safe; Command Centre, English). */

/** Merge: the kept CV is chosen in the dialog; the other one of the pair is merged into it. */
export const mergeCvsSchema = z
  .object({
    aId: f.uuid(),
    bId: f.uuid(),
    keptId: f.uuid(),
    notes: f.optionalText(CV_MERGE_NOTES_MAX),
  })
  .refine((v) => v.aId !== v.bId, { path: ["keptId"], message: "Choose two different CVs." })
  .refine((v) => v.keptId === v.aId || v.keptId === v.bId, { path: ["keptId"], message: "Choose which CV to keep." });

export const dismissPairSchema = z
  .object({
    aId: f.uuid(),
    bId: f.uuid(),
    reason: f.optionalText(CV_DUPLICATE_DISMISS_REASON_MAX),
  })
  .refine((v) => v.aId !== v.bId, { path: ["aId"], message: "Choose two different CVs." });

export const undoMergeSchema = z.object({ mergeId: f.uuid() });
