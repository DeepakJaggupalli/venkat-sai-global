import { z } from "zod";

import { DEFAULT_LOCALE, LOCALES } from "@/i18n/config";
import { f } from "@/lib/validation";

import {
  FLAG_ANSWERS,
  GULF_CURRENCIES,
  ITEM_ANSWERS,
  MAX_MONTHLY_AMOUNT,
  OFFER_COMMENT_MAX,
  OFFER_EMPLOYER_MAX,
  OFFER_FLAG_KEYS,
  OFFER_ITEM_KEYS,
  OFFER_KEEP_DAYS,
  OFFER_NAME_MAX,
  parseRateInput,
} from "./rules";
import type { GulfCurrency } from "./types";

/**
 * Form schemas of the offer letter checker (client-safe). Error texts are English: the public form maps field names
 * and codes to its own translations; the Command Centre shows them as they are.
 */

/** Only known points and questions with known answers (anything else is refused), and at least one answer. */
export const offerAnswersSchema = z
  .object({
    items: z.partialRecord(z.enum(OFFER_ITEM_KEYS), z.enum(ITEM_ANSWERS)),
    flags: z.partialRecord(z.enum(OFFER_FLAG_KEYS), z.enum(FLAG_ANSWERS)),
  })
  .strict()
  .refine((v) => Object.keys(v.items).length + Object.keys(v.flags).length > 0, "Answer at least one question");

const AMOUNT_INPUT = /^\d{1,6}(?:\.\d{1,3})?$/;

/**
 * "Send to our office". The phone is optional here because signed-in workers may be answered on their account; the
 * service requires it from guests. Consent must be given. The take-home amount and its currency go together.
 */
export const sendOfferCheckSchema = z
  .object({
    answers: offerAnswersSchema,
    phone: f.optionalPhone(),
    name: f.optionalText(OFFER_NAME_MAX),
    employerName: f.optionalText(OFFER_EMPLOYER_MAX),
    comment: f.optionalText(OFFER_COMMENT_MAX),
    salaryAmount: z
      .string()
      .trim()
      .regex(AMOUNT_INPUT, "Enter a valid amount")
      .transform(Number)
      .pipe(z.number().max(MAX_MONTHLY_AMOUNT, "Amount is too large"))
      .optional(),
    salaryCurrency: z.enum(GULF_CURRENCIES, { error: "Choose a valid currency" }).optional(),
    consentToContact: f.bool().refine((v) => v, "Agree that we may call or WhatsApp you about this offer"),
    locale: z.enum(LOCALES).catch(DEFAULT_LOCALE),
    /** Honeypot (hidden field). */
    website: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if ((v.salaryAmount === undefined) !== (v.salaryCurrency === undefined)) {
      ctx.addIssue({ code: "custom", path: ["salaryAmount"], message: "Give the amount together with its currency" });
    }
  });
export type SendOfferCheckInput = z.output<typeof sendOfferCheckSchema>;

const RATE_MESSAGE = "Enter rupees from 1 to 1000, with at most 4 decimals";

/** Exchange rates (Command Centre): one optional field per currency; blank removes the currency from the converter. */
export const offerRatesFormSchema = z
  .object(Object.fromEntries(GULF_CURRENCIES.map((c) => [c, z.string().trim().optional()])) as Record<GulfCurrency, z.ZodOptional<z.ZodString>>)
  .transform((v, ctx) => {
    const rates = {} as Record<GulfCurrency, number | null>;
    for (const currency of GULF_CURRENCIES) {
      const raw = v[currency];
      if (!raw) {
        rates[currency] = null;
        continue;
      }
      const rateE4 = parseRateInput(raw);
      if (rateE4 === null) ctx.addIssue({ code: "custom", path: [currency], message: RATE_MESSAGE });
      rates[currency] = rateE4;
    }
    return rates;
  });
export type OfferRatesFormInput = z.output<typeof offerRatesFormSchema>;

export const keepDaysSchema = z.object({ keepDays: f.int({ min: OFFER_KEEP_DAYS.min, max: OFFER_KEEP_DAYS.max }) });
