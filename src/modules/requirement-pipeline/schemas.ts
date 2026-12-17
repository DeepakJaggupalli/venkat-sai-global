/**
 * Requirement pipeline board: URL filters and the move input (client-safe zod). Bad URL values are dropped, never an
 * error page.
 */
import { z } from "zod";

import { f } from "@/lib/validation";

import { MOVE_NOTE_MAX, PIPELINE_SOURCES, PIPELINE_STAGES } from "./stages";

const optionalParam = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined)
    .catch(undefined);

export const pipelineFiltersSchema = z.object({
  /** Name, CV code (VSG-CV-…) or application code. */
  q: optionalParam(120),
  trade: optionalParam(120),
  source: z.enum(PIPELINE_SOURCES).optional().catch(undefined),
  stage: z.enum(PIPELINE_STAGES).optional().catch(undefined),
  stuck: z.literal("1").optional().catch(undefined),
  /** Show not going ahead (CV not suitable or on hold, closed applications, interview result Not selected). */
  closed: z.literal("1").optional().catch(undefined),
});
export type PipelineFilters = z.output<typeof pipelineFiltersSchema>;

export const PIPELINE_FILTER_KEYS = ["q", "trade", "source", "stage", "stuck", "closed"] as const satisfies readonly (keyof PipelineFilters)[];

export const PIPELINE_MOVE_KINDS = ["cv", "application"] as const;
export type PipelineMoveKind = (typeof PIPELINE_MOVE_KINDS)[number];

/** One card move: the record, the column it goes to and an optional note to the worker. */
export const pipelineMoveSchema = z.object({
  requirementId: f.uuid(),
  kind: f.enumOf(PIPELINE_MOVE_KINDS),
  id: f.uuid(),
  to: f.enumOf(PIPELINE_STAGES),
  note: z.string().trim().max(MOVE_NOTE_MAX, `Keep the note under ${MOVE_NOTE_MAX} characters`).optional(),
});
export type PipelineMoveInput = z.output<typeof pipelineMoveSchema>;
