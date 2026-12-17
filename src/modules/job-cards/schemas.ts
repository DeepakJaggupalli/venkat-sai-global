/**
 * Job card parameter schemas (client-safe).
 */
import { z } from "zod";

import { SHARE_SITE_KEY_RE } from "@/modules/share-kit/sites";

import { JOB_CARD_SIZES } from "./layout";

export const jobCardPosterIdSchema = z.uuid();

export const jobCardSizeSchema = z.enum(JOB_CARD_SIZES);

/** QR target: a share kit site key; blank or missing = the requirement page. An unknown value falls back to the page. */
export const jobCardQrSchema = z
  .string()
  .regex(SHARE_SITE_KEY_RE)
  .optional()
  .catch(undefined);

/** GET .../cards/image?size=square|story&qr=<site>&download=1 */
export const jobCardImageQuerySchema = z.object({
  size: jobCardSizeSchema,
  qr: jobCardQrSchema,
  download: z.literal("1").optional().catch(undefined),
});

export type JobCardImageQuery = z.output<typeof jobCardImageQuerySchema>;
