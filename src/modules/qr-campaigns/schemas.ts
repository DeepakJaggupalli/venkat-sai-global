/**
 * Zod schemas of the QR campaign tracker (no server-only imports; used by the actions and the pages' search params).
 *
 * The cost stays a decimal STRING here; the service converts it to exact minor units with the currency's decimals.
 * A blank code means "make one from the name".
 */
import { z } from "zod";

import {
  QR_CAMPAIGN_CODE_RE,
  QR_CAMPAIGN_KINDS,
  QR_CAMPAIGN_NAME_MAX,
  QR_CAMPAIGN_NOTES_MAX,
  QR_CAMPAIGN_PLACE_MAX,
  QR_CAMPAIGN_STATUSES,
} from "@/db/schema/qr-campaigns";
import { f, isCalendarDay } from "@/lib/validation";
import { optionalDecimalAmount } from "@/modules/commercial/schemas";

import { safeLandingPath } from "./landing";

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const optionalDay = z.preprocess(
  blankToUndefined,
  z
    .string()
    .trim()
    .regex(/^(?:19|20)\d{2}-\d{2}-\d{2}$/, "Enter a valid date")
    .refine(isCalendarDay, "Enter a valid date")
    .optional(),
);

export const campaignFormSchema = z
  .object({
    id: z.preprocess(blankToUndefined, f.optionalUuid()),
    name: f.text({ max: QR_CAMPAIGN_NAME_MAX, label: "Name" }),
    kind: f.enumOf(QR_CAMPAIGN_KINDS, "Choose where the campaign runs"),
    code: z.preprocess(
      blankToUndefined,
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(QR_CAMPAIGN_CODE_RE, "Use 3 to 40 small letters, digits and hyphens, starting and ending with a letter or digit")
        .optional(),
    ),
    place: z.preprocess(blankToUndefined, f.optionalText(QR_CAMPAIGN_PLACE_MAX)),
    landingPath: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? "/" : v),
      z
        .string()
        .trim()
        .transform((v, ctx) => {
          const safe = safeLandingPath(v);
          if (!safe) ctx.addIssue({ code: "custom", message: "Enter a page of this website that starts with /, such as /send-cv. Portal and admin pages cannot be used." });
          return safe ?? "/";
        }),
    ),
    startsOn: optionalDay,
    endsOn: optionalDay,
    cost: z.preprocess(blankToUndefined, optionalDecimalAmount("Cost")),
    costCurrency: z.preprocess(blankToUndefined, f.currencyCode().optional()),
    notes: z.preprocess(blankToUndefined, f.optionalText(QR_CAMPAIGN_NOTES_MAX)),
  })
  .superRefine((v, ctx) => {
    if (v.cost !== undefined && !v.costCurrency) ctx.addIssue({ code: "custom", path: ["costCurrency"], message: "Choose the currency of the cost" });
    if (v.cost === undefined && v.costCurrency) ctx.addIssue({ code: "custom", path: ["cost"], message: "Enter the cost, or clear the currency" });
    if (v.startsOn && v.endsOn && v.endsOn < v.startsOn) ctx.addIssue({ code: "custom", path: ["endsOn"], message: "The end date cannot be before the start date" });
  });
export type CampaignFormInput = z.output<typeof campaignFormSchema>;

export const campaignStatusSchema = z.object({ id: f.uuid(), status: f.enumOf(QR_CAMPAIGN_STATUSES) });
export type CampaignStatusInput = z.output<typeof campaignStatusSchema>;

/** The [id] of a campaign page or download, checked before it reaches a query. */
export function isCampaignId(value: string): boolean {
  return z.uuid().safeParse(value).success;
}

/** ?format= of the QR download. */
export const qrFormatSchema = z.enum(["svg", "png"]).catch("png");

/** ?status=&kind= on the list; anything invalid is dropped. */
export const campaignListSearchSchema = z.object({
  status: z.enum(QR_CAMPAIGN_STATUSES).optional().catch(undefined),
  kind: z.enum(QR_CAMPAIGN_KINDS).optional().catch(undefined),
});
export type CampaignListSearch = z.output<typeof campaignListSearchSchema>;
