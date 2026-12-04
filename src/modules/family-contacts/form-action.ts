import "server-only";

import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";

import type { Locale } from "@/i18n/config";
import type { TFunction } from "@/i18n/server";
import { ActionError, formDataToObject, zodFieldErrors, type ActionResult, type ActionState, type FieldErrors } from "@/lib/actions";
import { logger } from "@/lib/logger";

import { familyT, staffFamilyT } from "./i18n";

/**
 * Server Action wrappers for the family-contacts forms. Same contract as createFormAction / createAction
 * (src/lib/actions.ts), plus translation (precedent: authFormAction): zod messages and ActionError messages are
 * worker-family keys, rendered in the right language before they reach the client. `localeOf` picks the language
 * from the raw input (the family page sends its ?lang) or the request (the visitor's cookie); staff actions pass
 * "staff" (English, with staff wording: staffFamilyT). The handler gets the translator for its success message.
 */

type Failure = Extract<ActionResult, { ok: false }>;
type LocaleOf = ((raw: Record<string, unknown>) => Locale | Promise<Locale>) | "staff";

function translateFieldErrors(fieldErrors: FieldErrors, t: TFunction): FieldErrors {
  return Object.fromEntries(Object.entries(fieldErrors).map(([field, messages]) => [field, messages.map((message) => t(message))]));
}

function failureFrom(error: unknown, t: TFunction): Failure {
  if (error instanceof ActionError) {
    return { ok: false, error: t(error.message), code: error.code, fieldErrors: error.fieldErrors ? translateFieldErrors(error.fieldErrors, t) : undefined };
  }
  logger.error("Family contacts action failed", { error });
  return { ok: false, error: t("errors.generic") };
}

async function run<TSchema extends z.ZodType, TResult>(
  schema: TSchema,
  raw: Record<string, unknown>,
  localeOf: LocaleOf,
  handler: (input: z.output<TSchema>, t: TFunction) => Promise<ActionResult<TResult> | void>,
): Promise<ActionResult<TResult>> {
  const t = localeOf === "staff" ? staffFamilyT() : familyT(await localeOf(raw));
  let parsed: z.ZodSafeParseResult<z.output<TSchema>>;
  try {
    parsed = schema.safeParse(raw);
  } catch (error) {
    logger.warn("Family contacts input could not be parsed", { error });
    return { ok: false, error: t("errors.fix") };
  }
  if (!parsed.success) return { ok: false, error: t("errors.fix"), fieldErrors: translateFieldErrors(zodFieldErrors(parsed.error), t) };
  try {
    return (await handler(parsed.data, t)) ?? { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    return failureFrom(error, t);
  }
}

/** For forms: `useActionState(action, null)`. */
export function familyFormAction<TSchema extends z.ZodType, TResult = undefined>(
  schema: TSchema,
  handler: (input: z.output<TSchema>, t: TFunction) => Promise<ActionResult<TResult> | void>,
  localeOf: LocaleOf,
): (prevState: ActionState<TResult>, formData: FormData) => Promise<ActionResult<TResult>> {
  return async (_prev, formData) => run(schema, formDataToObject(formData), localeOf, handler);
}

/** For buttons (a bound argument), e.g. Remove. */
export function familyAction<TSchema extends z.ZodType, TResult = undefined>(
  schema: TSchema,
  handler: (input: z.output<TSchema>, t: TFunction) => Promise<ActionResult<TResult> | void>,
  localeOf: LocaleOf,
): (input: z.input<TSchema>) => Promise<ActionResult<TResult>> {
  return async (input) => run(schema, (input ?? {}) as Record<string, unknown>, localeOf, handler);
}
