import "server-only";

import type { FeatureKey } from "@/config/features";
import { logger } from "@/lib/logger";
import type { StaffContext } from "@/modules/identity/authz";

import { CALENDAR_SOURCES, CALENDAR_TYPES, compareItems, sourcesFor, visibleSources } from "../rules";
import type { CalendarItem, CalendarSourceKey, CalendarType, SourceQuery, SourceResult } from "../types";
import { loadEmployerPapers, loadEvents, loadLeadFollowUps, loadMyTasks, loadRequirementJoining } from "./office";
import { loadBookingSlots, loadCvDepartures, loadInterviews, loadMobilisations, loadSkillAssessments } from "./recruitment";
import { loadTravelSteps } from "./travel-steps";
import { loadContractEnds, loadHelpRequests, loadPassports } from "./workers";
import { loadComplianceItems } from "./compliance";
import { loadStaffLeave } from "./staff-leave";
import { loadOfficeHolidays } from "./office-hours";

/** One read-only loader per source (adding a source: one loader here plus one CALENDAR_SOURCES entry). */
export const SOURCE_LOADERS: Record<CalendarSourceKey, (q: SourceQuery) => Promise<SourceResult>> = {
  booking_slot: loadBookingSlots,
  interview: loadInterviews,
  skill_assessment: loadSkillAssessments,
  mobilisation: loadMobilisations,
  cv_departure: loadCvDepartures,
  cv_travel_step: loadTravelSteps,
  requirement_joining: loadRequirementJoining,
  employer_paper: loadEmployerPapers,
  contract_end: loadContractEnds,
  cv_passport: loadPassports,
  help_request: loadHelpRequests,
  lead_follow_up: loadLeadFollowUps,
  staff_task: loadMyTasks,
  cms_event: loadEvents,
  compliance_item: loadComplianceItems,
  staff_leave: loadStaffLeave,
  office_holiday: loadOfficeHolidays,
};

export type LoadCalendarInput = {
  from: string;
  to: string;
  zone: string;
  selected: readonly CalendarType[];
  limit: number;
  now: Date;
  forFeed: boolean;
  enabled: ReadonlySet<FeatureKey>;
};

export type LoadedCalendar = { items: CalendarItem[]; truncated: CalendarType[]; failed: CalendarType[] };

function inOrder(types: Set<CalendarType>): CalendarType[] {
  return CALENDAR_TYPES.filter((t) => types.has(t));
}

/**
 * Every item the staff member may see in the range: only the sources whose page they could open (and whose switch is
 * on), only those giving a selected kind, and only calendar-link sources for a link. The sources run in parallel; a
 * failing one is logged by its key and reported in `failed` while the others still show.
 */
export async function loadCalendarItems(ctx: StaffContext, input: LoadCalendarInput): Promise<LoadedCalendar> {
  const run = sourcesFor(input.selected, visibleSources(ctx.permissions, input.enabled)).filter((key) => !input.forFeed || CALENDAR_SOURCES[key].inFeed);
  const query: SourceQuery = {
    ctx,
    from: input.from,
    to: input.to,
    zone: input.zone,
    selected: input.selected,
    sources: new Set(run),
    limit: input.limit,
    now: input.now,
    forFeed: input.forFeed,
  };
  const settled = await Promise.allSettled(run.map((key) => SOURCE_LOADERS[key](query)));
  const items: CalendarItem[] = [];
  const truncated = new Set<CalendarType>();
  const failed = new Set<CalendarType>();
  settled.forEach((outcome, i) => {
    const key = run[i]!;
    const kinds = CALENDAR_SOURCES[key].types.filter((t) => input.selected.includes(t));
    if (outcome.status === "rejected") {
      logger.error("Office calendar source failed", { source: key, error: outcome.reason });
      kinds.forEach((t) => failed.add(t));
      return;
    }
    if (outcome.value.truncated) kinds.forEach((t) => truncated.add(t));
    // Booking slots carry three kinds: keep only the selected ones.
    items.push(...outcome.value.items.filter((item) => input.selected.includes(item.type)));
  });
  return { items: items.sort(compareItems), truncated: inOrder(truncated), failed: inOrder(failed) };
}
