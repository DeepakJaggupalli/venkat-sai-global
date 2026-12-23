/**
 * Import centre input rules (client-safe): the kind of file, the possible duplicates staff ticked to keep, the hash of
 * the checked file and the batch to undo. The workbook itself is read by parse.ts.
 */
import { z } from "zod";

import { DATA_IMPORT_KINDS } from "@/db/schema/data-imports";
import { f } from "@/lib/validation";

export const importKindSchema = z.enum(DATA_IMPORT_KINDS, { error: "Choose what the file holds" });

/** Excel row numbers (header = 1, so data rows start at 2). */
const rowNumber = z.coerce.number().int().min(2).max(1_000_000);

/** Form fields posted with the file to check/run/errors (multipart; `keepRows` repeated or comma separated). */
export const importRequestSchema = z.object({
  kind: importKindSchema,
  fileHash: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  keepRows: z.array(rowNumber).max(10_000, "Too many rows ticked").default([]),
});
export type ImportRequestInput = z.output<typeof importRequestSchema>;

/** GET /admin/imports/template?kind=… */
export const importTemplateQuerySchema = z.object({ kind: importKindSchema });

/** ?kind= on the import centre page (an unknown value falls back to the first kind shown). */
export const importPageKindSchema = importKindSchema.optional().catch(undefined);

export const undoImportSchema = z.object({ batchId: f.uuid() });
