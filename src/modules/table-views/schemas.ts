import { z } from "zod";

import { STAFF_SAVED_FILTER_NAME_MAX, STAFF_TABLE_DENSITIES, STAFF_TABLE_KEYS } from "@/db/schema/staff-table-views";

import { HIDDEN_COLUMNS_MAX } from "./rules";

/** Table tools inputs. The service re-checks every column id and query parameter against the registry. */

const tableKey = z.enum(STAFF_TABLE_KEYS);
const filterId = z.string().trim().min(1).max(64);
const filterName = z.string().trim().min(1, "Give the filter a name").max(STAFF_SAVED_FILTER_NAME_MAX, `At most ${STAFF_SAVED_FILTER_NAME_MAX} characters`);

export const hiddenColumnsSchema = z.object({ tableKey, hidden: z.array(z.string().trim().min(1).max(60)).max(HIDDEN_COLUMNS_MAX) });
export const densitySchema = z.object({ tableKey, density: z.enum(STAFF_TABLE_DENSITIES) });
/** The current URL query; only the list's own filters are kept (see filterQuery). */
export const saveFilterSchema = z.object({ tableKey, name: filterName, query: z.string().max(4000) });
export const renameFilterSchema = z.object({ tableKey, id: filterId, name: filterName });
export const deleteFilterSchema = z.object({ tableKey, id: filterId });

export type HiddenColumnsInput = z.output<typeof hiddenColumnsSchema>;
export type DensityInput = z.output<typeof densitySchema>;
export type SaveFilterInput = z.output<typeof saveFilterSchema>;
export type RenameFilterInput = z.output<typeof renameFilterSchema>;
export type DeleteFilterInput = z.output<typeof deleteFilterSchema>;
