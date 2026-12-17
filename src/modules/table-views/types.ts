import type { StaffSavedFilter, StaffTableDensity, StaffTableKey } from "@/db/schema/staff-table-views";

import type { TableToolColumn } from "./registry";

/**
 * What a list page and its View / Saved filters menus need (serialisable). Null from getTableView while
 * admin.table_tools is off: the page then renders exactly as before.
 */
export type TableView = {
  key: StaffTableKey;
  /** Columns offered in the Columns menu (empty while admin.table_columns is off). */
  columns: TableToolColumn[];
  /** Columns this staff member hid (empty while admin.table_columns is off). */
  hiddenColumns: string[];
  /** Row density (null while admin.table_density is off: the standard rows). */
  density: StaffTableDensity | null;
  sticky: boolean;
  /** This staff member's saved filters for the list (null while admin.table_saved_filters is off). */
  savedFilters: StaffSavedFilter[] | null;
  maxSaved: number;
};
