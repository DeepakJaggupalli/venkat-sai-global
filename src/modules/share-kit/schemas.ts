/**
 * Share kit form and parameter schemas (client-safe).
 */
import { z } from "zod";

import { isShareSitePostUrl, SHARE_IMAGE_SIZES, SHARE_SITE_KEY_RE, SHARE_SITE_LIMITS } from "./sites";

export const shareKitPosterIdSchema = z.uuid();

export const shareKitImageSizeSchema = z.enum(SHARE_IMAGE_SIZES);

export const shareSiteInputSchema = z.object({
  key: z.string().regex(SHARE_SITE_KEY_RE, "Use 2 to 32 small letters, numbers or underscores"),
  name: z.string().trim().min(1, "Enter the site name").max(SHARE_SITE_LIMITS.name, `At most ${SHARE_SITE_LIMITS.name} characters`),
  postUrl: z
    .string()
    .trim()
    .max(SHARE_SITE_LIMITS.postUrl, `At most ${SHARE_SITE_LIMITS.postUrl} characters`)
    .refine(isShareSitePostUrl, "Enter the https address of the page you post from"),
  text: z.string().trim().min(1, "Enter the text").max(SHARE_SITE_LIMITS.text, `At most ${SHARE_SITE_LIMITS.text} characters`),
  image: z.enum(SHARE_IMAGE_SIZES, "Choose a picture size"),
  enabled: z.boolean(),
});

export type ShareSiteInput = z.output<typeof shareSiteInputSchema>;

/** The whole site list from the admin form (`sites:json`), in the order shown. */
export const saveShareSitesSchema = z.object({
  sites: z
    .array(shareSiteInputSchema)
    .max(SHARE_SITE_LIMITS.sites, `At most ${SHARE_SITE_LIMITS.sites} sites`)
    .superRefine((sites, issue) => {
      const seen = new Set<string>();
      sites.forEach((site, index) => {
        if (seen.has(site.key)) issue.addIssue({ code: "custom", path: [index, "key"], message: "Two sites have the same key. Give the new site another name." });
        seen.add(site.key);
      });
    }),
});

export type SaveShareSitesInput = z.output<typeof saveShareSitesSchema>;
