import "server-only";

import { and, eq, inArray, isNull, or } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { employerWatchAllowances, employerWatchFlags, jobs, organizations, requirementRequests } from "@/db/schema";
import type { EmployerWatchReason } from "@/db/schema/employer-watch";
import { ActionError } from "@/lib/actions";
import { featureOn } from "@/modules/settings/feature-gate";

import { DO_NOT_SEND_CODE, type WatchSubjectKind } from "./constants";
import { addWorkerBlockedMessage, doNotSendMessage, subjectRef, unallowedFlags, type WatchSubject, type WatchSubjectRef } from "./rules";

export type { WatchSubject } from "./rules";

/** The allowance column that names a subject. */
export function allowanceSubjectColumn(kind: WatchSubjectKind) {
  return kind === "requirement" ? employerWatchAllowances.requirementId : kind === "candidate" ? employerWatchAllowances.candidateId : employerWatchAllowances.cvSubmissionId;
}

type BlockingFlag = { id: string; reason: EmployerWatchReason };

/** The employer's active Do not send flags; none while the switch (ops.employer_watch) is off. */
async function activeDoNotSendFlags(organizationId: string, tx: DbOrTx): Promise<BlockingFlag[]> {
  if (!(await featureOn("ops.employer_watch"))) return [];
  return tx
    .select({ id: employerWatchFlags.id, reason: employerWatchFlags.reason })
    .from(employerWatchFlags)
    .where(and(eq(employerWatchFlags.organizationId, organizationId), eq(employerWatchFlags.level, "do_not_send"), isNull(employerWatchFlags.clearedAt)));
}

/** The flags that none of the subjects has a live allowance for (a newer flag needs a new allowance). */
async function flagsNotAllowed(flags: readonly BlockingFlag[], subjects: readonly WatchSubjectRef[], tx: DbOrTx): Promise<BlockingFlag[]> {
  const allowed = await tx
    .select({ flagId: employerWatchAllowances.flagId })
    .from(employerWatchAllowances)
    .where(
      and(
        inArray(employerWatchAllowances.flagId, flags.map((f) => f.id)),
        or(...subjects.map((s) => eq(allowanceSubjectColumn(s.kind), s.id))),
        isNull(employerWatchAllowances.revokedAt),
      ),
    );
  return unallowedFlags(flags, new Set(allowed.map((a) => a.flagId)));
}

async function employerName(organizationId: string, tx: DbOrTx): Promise<string> {
  const [org] = await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  return org?.name ?? "This employer";
}

/**
 * The do-not-send check. Call it ONLY for staff actions that move a worker (or a requirement) forward for an employer:
 * employers, partners and candidates are never blocked, so a flag can never leak through their errors.
 * Does nothing without an organisation or while the switch (ops.employer_watch) is off. Otherwise throws
 * ActionError(code employer_do_not_send) when the employer has an active Do not send flag the subject has no live
 * allowance for. Imports only the database, schema, rules and the feature gate: safe to call from any service.
 */
export async function assertCanSendWorkers(organizationId: string | null | undefined, subject: WatchSubject, tx: DbOrTx = db): Promise<void> {
  if (!organizationId) return;
  const flags = await activeDoNotSendFlags(organizationId, tx);
  if (!flags.length) return;
  const ref = subjectRef(subject);
  const open = await flagsNotAllowed(flags, [ref], tx);
  if (!open.length) return;
  throw new ActionError(doNotSendMessage({ employerName: await employerName(organizationId, tx), reasons: open.map((f) => f.reason), subject: ref.kind }), { code: DO_NOT_SEND_CODE });
}

/**
 * The do-not-send check for adding a worker to one of the employer's jobs (staff assignment, accepted partner
 * submission; staff only, like assertCanSendWorkers). The worker has no application with this employer yet, so besides
 * an allowance for the worker (given on another application with the employer) a live allowance for the job's
 * requirement counts: "Allow this requirement" lets staff add workers to its jobs. Moving each worker forward still
 * needs that worker's own allowance.
 */
export async function assertCanAddWorker(organizationId: string | null | undefined, input: { candidateId: string; jobId: string }, tx: DbOrTx = db): Promise<void> {
  if (!organizationId) return;
  const flags = await activeDoNotSendFlags(organizationId, tx);
  if (!flags.length) return;
  // Only the employer's own requirement can carry an allowance for its flags (allowDespiteFlag checks the same).
  const [link] = await tx
    .select({ requirementId: requirementRequests.id })
    .from(jobs)
    .innerJoin(requirementRequests, eq(requirementRequests.id, jobs.requirementId))
    .where(and(eq(jobs.id, input.jobId), eq(requirementRequests.organizationId, organizationId)))
    .limit(1);
  const subjects: WatchSubjectRef[] = [{ kind: "candidate", id: input.candidateId }];
  if (link) subjects.push({ kind: "requirement", id: link.requirementId });
  const open = await flagsNotAllowed(flags, subjects, tx);
  if (!open.length) return;
  const message = addWorkerBlockedMessage({ employerName: await employerName(organizationId, tx), reasons: open.map((f) => f.reason), requirementCanBeAllowed: Boolean(link) });
  throw new ActionError(message, { code: DO_NOT_SEND_CODE });
}
