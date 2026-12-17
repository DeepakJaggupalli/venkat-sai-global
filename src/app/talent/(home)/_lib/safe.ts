import "server-only";

import { unstable_rethrow } from "next/navigation";

import { logger } from "@/lib/logger";

/**
 * Load one People Portal home block; a failing block shows its empty state instead of breaking the page. Next's own
 * signals (redirect, not found, dynamic rendering) keep propagating. Only the error name and database code are logged:
 * a failed query's message carries its parameters (the phone number, ids), which must not reach the logs.
 */
export async function safe<T>(label: string, load: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await load();
  } catch (error) {
    unstable_rethrow(error);
    const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
    logger.warn("Talent dashboard block failed", { block: label, errorName: error instanceof Error ? error.name : typeof error, code: typeof cause?.code === "string" ? cause.code : undefined });
    return fallback;
  }
}
