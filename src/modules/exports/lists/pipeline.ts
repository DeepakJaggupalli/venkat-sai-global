import "server-only";

import { z } from "zod";

import { EXPORT_MAX_ROWS, formatExportDate, formatExportDateTime, type XlsxColumn } from "@/lib/xlsx-export";
import { formatSlotDate } from "@/modules/bookings/rules";
import { BOOKING_OUTCOME_LABELS, BOOKING_STATUS_LABELS } from "@/modules/bookings/schemas";
import type { StaffContext } from "@/modules/identity/authz";
import { listRequirements } from "@/modules/operations/queries";
import { loadRequirementPipeline, type PipelineCard } from "@/modules/requirement-pipeline/queries";
import { PIPELINE_SOURCE_LABELS, PIPELINE_STAGE_LABELS, PIPELINE_STAGES } from "@/modules/requirement-pipeline/stages";
import { TRAVEL_BLOCK_LABELS, TRAVEL_STEP_LABELS } from "@/modules/travel-steps/rules";

import type { ExportSheet } from "../http";

import { filterLabels, optionalSearch } from "./filters";
import { PIPELINE_EXPORT_HEADERS } from "./headers";

/**
 * Requirement pipeline boards as an export centre list (exports.list_pipeline under ops.requirement_pipeline;
 * requirements.view + candidates.view, the board's permission). One row per card, read through the board's own
 * loader (same columns, same rules, same per-board card limit), people not going ahead included with the reason.
 * Without `requirement`, every open requirement's board, newest first, until the file's row cap. Cards carry no
 * contact details.
 */

export const pipelineExportFiltersSchema = z.object({
  requirement: z.uuid().optional(),
  column: z.enum(PIPELINE_STAGES).optional(),
  q: optionalSearch(120),
});
export type PipelineExportFilters = z.output<typeof pipelineExportFiltersSchema>;

/** Most boards read for one file (each board is several reads). */
const MAX_BOARDS = 100;

type Row = PipelineCard & { requirement: { code: string; title: string; organizationName: string | null } };

export async function pipelineExportSheet(ctx: StaffContext, filters: PipelineExportFilters): Promise<ExportSheet<Row> | null> {
  const boardFilters = { q: filters.q, trade: undefined, stage: filters.column, closed: "1" as const };
  let requirementIds: string[];
  let moreRequirements = false;
  if (filters.requirement) requirementIds = [filters.requirement];
  else {
    const open = await listRequirements(ctx, { status: "open" }, { page: 1, pageSize: MAX_BOARDS, offset: 0 });
    requirementIds = open.items.map((r) => r.id);
    moreRequirements = open.total > requirementIds.length;
  }

  const rows: Row[] = [];
  let boardsCut = false;
  let rowsCut = false;
  for (const [index, id] of requirementIds.entries()) {
    const board = await loadRequirementPipeline(ctx, id, boardFilters);
    if (!board) {
      if (filters.requirement) return null;
      continue;
    }
    if (board.truncated) boardsCut = true;
    for (const stage of PIPELINE_STAGES) for (const card of board.columns[stage]) rows.push({ ...card, requirement: board.requirement });
    if (rows.length >= EXPORT_MAX_ROWS) {
      rowsCut = index < requirementIds.length - 1;
      break;
    }
  }

  const since = (at: Date | string | null) => (!at ? "" : typeof at === "string" ? formatExportDate(at) : formatExportDateTime(at));
  const byHeader: Record<(typeof PIPELINE_EXPORT_HEADERS)[number], XlsxColumn<Row>["value"]> = {
    Requirement: (r) => r.requirement.code,
    "Requirement title": (r) => r.requirement.title,
    Organisation: (r) => r.requirement.organizationName ?? "",
    Column: (r) => PIPELINE_STAGE_LABELS[r.stage],
    Name: (r) => r.name,
    Reference: (r) => r.code ?? "",
    Trade: (r) => r.trade,
    "Came from": (r) => (r.kind === "booking" ? "Interview day booking" : PIPELINE_SOURCE_LABELS[r.kind]),
    "In column since": (r) => since(r.since),
    "On shortlist": (r) => (r.onShortlist ? "Yes" : "No"),
    "Interview day": (r) =>
      r.booking ? `${formatSlotDate(r.booking.date, "short")}: ${r.booking.outcome ? BOOKING_OUTCOME_LABELS[r.booking.outcome] : BOOKING_STATUS_LABELS[r.booking.status]}` : "",
    "Medical and visa step": (r) => (r.travel ? [TRAVEL_STEP_LABELS[r.travel.step], r.travel.block ? `Blocked: ${TRAVEL_BLOCK_LABELS[r.travel.block]}` : null].filter(Boolean).join(", ") : ""),
    Stuck: (r) => (r.travel?.stuck ? `Yes, ${r.travel.daysOnStep} days` : ""),
    "Not going ahead": (r) => r.closed ?? "",
  };
  return {
    title: "Requirement pipeline boards",
    filters: filterLabels([
      filters.requirement ? `Requirement: ${rows[0]?.requirement.code ?? "one requirement"}` : "Every open requirement",
      filters.column && `Column: ${PIPELINE_STAGE_LABELS[filters.column]}`,
      filters.q && `Search: "${filters.q}"`,
      moreRequirements && `First ${MAX_BOARDS} open requirements only`,
      boardsCut && "Some boards are longer than the board's card limit (Settings): their newest cards only",
      rowsCut && "Stopped at the file's row limit: later boards are not included",
    ]),
    filterValues: { ...filters, boards: requirementIds.length, boardsCut, moreRequirements },
    rows,
    total: rows.length,
    columns: PIPELINE_EXPORT_HEADERS.map((header) => ({ header, value: byHeader[header] })),
  };
}
