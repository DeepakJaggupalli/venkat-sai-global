/**
 * Zod schemas of Branches (no server-only imports; used by the actions and the pages' search params).
 * Blank inputs arrive as undefined (formDataToObject), so every optional field simply stays unset.
 */
import { z } from "zod";

import {
  BRANCH_ADDRESS_MAX,
  BRANCH_CITY_MAX,
  BRANCH_CODE_RE,
  BRANCH_MAP_URL_MAX,
  BRANCH_NAME_MAX,
  BRANCH_NOTES_MAX,
  BRANCH_RECORD_KINDS,
  BRANCH_SORT_MAX,
} from "@/db/schema/branches";
import { f } from "@/lib/validation";

const EMAIL_MAX = 254;

export const branchFormSchema = z.object({
  id: f.optionalUuid(),
  code: z
    .string({ error: "Short code is required" })
    .trim()
    .toUpperCase()
    .regex(BRANCH_CODE_RE, "Use 2 to 8 capital letters or digits, such as VSKP or KKD2"),
  name: f.text({ max: BRANCH_NAME_MAX, label: "Name" }),
  city: f.optionalText(BRANCH_CITY_MAX),
  address: f.text({ max: BRANCH_ADDRESS_MAX, label: "Address" }),
  phone: f.optionalPhone(),
  whatsapp: f.optionalPhone(),
  email: f.optionalEmail().refine((v) => v === undefined || v.length <= EMAIL_MAX, "Email is too long"),
  mapUrl: z
    .string()
    .trim()
    .max(BRANCH_MAP_URL_MAX, "The link is too long")
    .refine((v) => {
      try {
        return new URL(v).protocol === "https:";
      } catch {
        return false;
      }
    }, "Enter a map link starting with https://")
    .optional(),
  showOnContact: f.bool(),
  sortOrder: f.optionalInt({ min: 0, max: BRANCH_SORT_MAX }),
  notes: f.optionalText(BRANCH_NOTES_MAX),
});
export type BranchFormInput = z.output<typeof branchFormSchema>;

export const branchIdSchema = z.object({ id: f.uuid() });

/** Put a staff member in a branch; no branchId = take them out of their branch. */
export const assignStaffSchema = z.object({ userId: f.uuid(), branchId: f.optionalUuid() });
export type AssignStaffInput = z.output<typeof assignStaffSchema>;

/** The branch card of a date, token queue or CV; no branchId = "Not set". */
export const recordBranchSchema = z.object({ kind: f.enumOf(BRANCH_RECORD_KINDS), id: f.uuid(), branchId: f.optionalUuid() });
export type RecordBranchInput = z.output<typeof recordBranchSchema>;

/** Records whose venue can take the branch address. */
export const VENUE_RECORD_KINDS = ["booking_slot", "queue_day"] as const;
export type VenueRecordKind = (typeof VENUE_RECORD_KINDS)[number];
export const branchVenueSchema = z.object({ kind: f.enumOf(VENUE_RECORD_KINDS), id: f.uuid() });

/** ?branch= on the bookings and token queue lists; anything invalid is dropped. */
export const branchParamSchema = z.uuid().optional().catch(undefined);
