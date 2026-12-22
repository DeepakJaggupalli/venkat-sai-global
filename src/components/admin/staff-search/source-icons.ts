import { Building2, CalendarDays, ClipboardList, FileText, LayoutGrid, ListChecks, UserRound, type LucideIcon } from "lucide-react";

import type { StaffSearchSource } from "@/modules/staff-search/sources";

/** Icon of each kind of result (palette and search page). */
export const SOURCE_ICON: Record<StaffSearchSource, LucideIcon> = {
  cvs: FileText,
  candidates: UserRound,
  employers: Building2,
  requirements: ClipboardList,
  bookings: CalendarDays,
  tasks: ListChecks,
  pages: LayoutGrid,
};
