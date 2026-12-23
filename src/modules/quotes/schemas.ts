/**
 * Quote forms (client-safe zod). Amounts are typed in the quote's currency as decimals and converted to minor units by
 * the service; lines post as `lines:json`. Length limits mirror the CHECK constraints of employer_quotes.
 */
import { z } from "zod";

import { f } from "@/lib/validation";

import { QUOTE_LIMITS, QUOTE_LINE_KINDS, QUOTE_MAX_LINES } from "./rules";

const blankToUndefined = (v: unknown) => (v === "" || v === null ? undefined : v);

const isoDay = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
    .refine((v) => {
      const d = new Date(`${v}T00:00:00.000Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
    }, "Enter a valid date");

export const quoteLineInputSchema = z
  .object({
    kind: z.enum(QUOTE_LINE_KINDS, { error: "Choose per worker or fixed" }),
    label: f.text({ max: QUOTE_LIMITS.lineLabel, label: "What this line is for" }),
    workers: z.preprocess(blankToUndefined, f.optionalInt({ min: 1, max: 10_000 })),
    unitAmount: z.preprocess(blankToUndefined, f.amount()),
    requirementLineId: z.preprocess(blankToUndefined, f.optionalUuid()),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "per_worker" && v.workers === undefined) ctx.addIssue({ code: "custom", path: ["workers"], message: "Enter the number of workers" });
  });
export type QuoteLineInput = z.output<typeof quoteLineInputSchema>;

export const quoteFormSchema = z
  .object({
    id: f.optionalUuid(),
    requirementId: f.optionalUuid(),
    title: f.text({ max: QUOTE_LIMITS.title, label: "Title" }),
    currency: f.currencyCode(),
    validUntil: isoDay("Valid until"),
    paymentTermsDays: f.optionalInt({ min: 0, max: 365 }),
    advancePercent: z.preprocess(blankToUndefined, z.coerce.number({ error: "Enter a percentage" }).min(0.01, "Enter more than 0").max(100, "Enter 100 or less").optional()),
    replacementDays: f.optionalInt({ min: 1, max: 730 }),
    recipientName: f.optionalText(QUOTE_LIMITS.name),
    recipientEmail: f.optionalEmail(),
    terms: f.longText(QUOTE_LIMITS.terms),
    taxNote: f.optionalText(QUOTE_LIMITS.taxNote),
    internalNote: f.optionalText(QUOTE_LIMITS.internalNote),
    lines: z.array(quoteLineInputSchema, { error: "Add at least one line" }).min(1, "Add at least one line").max(QUOTE_MAX_LINES, `Use at most ${QUOTE_MAX_LINES} lines`),
  })
  .refine((v) => Boolean(v.id) !== Boolean(v.requirementId), { path: ["_form"], message: "Open the quote from its requirement." });
export type QuoteFormInput = z.output<typeof quoteFormSchema>;

export const quoteIdSchema = z.object({ id: f.uuid() });

export const withdrawQuoteSchema = z.object({ id: f.uuid(), reason: f.optionalText(QUOTE_LIMITS.internalNote) });

export const standardTermsSchema = z.object({ terms: f.longText(QUOTE_LIMITS.standardTerms) });

const token = z.string({ error: "This link is not valid." }).trim().min(10, "This link is not valid.").max(512, "This link is not valid.");
const agree = f.bool().refine((v) => v, "Tick the box to confirm");

/** Link step 1: who is accepting; the code goes to the quote's recipient email. */
export const linkSendCodeSchema = z.object({
  token,
  name: f.text({ max: QUOTE_LIMITS.name, label: "Your name" }),
  designation: f.optionalText(QUOTE_LIMITS.name),
});
export type LinkSendCodeInput = z.output<typeof linkSendCodeSchema>;

/** Link step 2: the emailed code. */
export const linkAcceptSchema = z.object({
  token,
  name: f.text({ max: QUOTE_LIMITS.name, label: "Your name" }),
  designation: f.optionalText(QUOTE_LIMITS.name),
  code: z
    .string({ error: "Enter the 6-digit code" })
    .trim()
    .regex(/^\d{6}$/, "Enter the 6-digit code from the email"),
  agree,
});
export type LinkAcceptInput = z.output<typeof linkAcceptSchema>;

export const linkDeclineSchema = z.object({ token, reason: f.text({ max: QUOTE_LIMITS.declineReason, label: "Reason" }) });
export type LinkDeclineInput = z.output<typeof linkDeclineSchema>;

/** Employer Portal (employer.billing.manage): the session is the confirmation. */
export const portalAcceptSchema = z.object({
  id: f.uuid(),
  name: f.text({ max: QUOTE_LIMITS.name, label: "Your name" }),
  designation: f.optionalText(QUOTE_LIMITS.name),
  agree,
});
export type PortalAcceptInput = z.output<typeof portalAcceptSchema>;

export const portalDeclineSchema = z.object({ id: f.uuid(), reason: f.text({ max: QUOTE_LIMITS.declineReason, label: "Reason" }) });
export type PortalDeclineInput = z.output<typeof portalDeclineSchema>;

/** Admin list filters (search params). */
export const quoteListFiltersSchema = z.object({
  status: z.enum(["draft", "sent", "expired", "accepted", "declined", "withdrawn"]).optional().catch(undefined),
  organizationId: z.uuid().optional().catch(undefined),
  requirementId: z.uuid().optional().catch(undefined),
});
export type QuoteListFilters = z.output<typeof quoteListFiltersSchema>;
