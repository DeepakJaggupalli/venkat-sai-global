/**
 * Worker stories — zod schemas (client-safe). Worker-facing error messages are keys of the `worker-story` catalogue
 * ("error.story_short"): the worker forms translate them (see components/worker-stories/labels.ts). Staff schemas use
 * English messages.
 */
import { z } from "zod";

import { f } from "@/lib/validation";
import { tidyReviewText } from "@/modules/worker-reviews/schemas";

import {
  STORY_LOCALES,
  STORY_MAX,
  STORY_MIN,
  STORY_NAME_STYLES,
  STORY_PART_MAX,
  STORY_STAFF_NOTE_MAX,
  STORY_TABS,
  STORY_TRADE_MAX,
} from "./rules";

const CHECKIN_CODE = /^[0-9A-Z]{12}$/;

/** The private check-in code (12 characters), upper-cased. */
const checkinCode = z
  .string({ error: "error.link_expired" })
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(CHECKIN_CODE, "error.link_expired"));

/** Who is writing: the signed-in People Portal account, or the holder of a private check-in link. */
const portalVia = z.object({ via: z.literal("portal") });
const checkinVia = z.object({ via: z.literal("checkin"), code: checkinCode });
export const storyViaSchema = z.discriminatedUnion("via", [portalVia, checkinVia], { error: "error.generic" });
export type StoryVia = z.output<typeof storyViaSchema>;

/** Language of the page (`?lang=`) so answers come back in the worker's language. */
const lang = z.enum(STORY_LOCALES).optional().catch(undefined);

/** Text tidied (CRLF counted once, trailing spaces dropped) BEFORE the length checks. */
const storyBody = z
  .string({ error: "error.story_short" })
  .transform(tidyReviewText)
  .pipe(z.string().min(STORY_MIN, "error.story_short").max(STORY_MAX, "error.story_long"));

const storyExtra = z.preprocess(
  (v) => (typeof v === "string" ? tidyReviewText(v) || undefined : v),
  z.string().max(STORY_PART_MAX, "error.part_long").optional(),
);

const oneLine = (value: string) => value.replace(/\s+/gu, " ").trim();

const countryCode = z.preprocess(
  (v) => (v === "" || v === null ? undefined : v),
  z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "error.country")
    .transform((v) => v.toUpperCase())
    .optional(),
);

/** Hidden honeypot input: accepted (never a validation error, so bots learn nothing); the service checks it. */
const honeypot = z.string().max(500).optional();

const submitFields = {
  story: storyBody,
  helped: storyExtra,
  advice: storyExtra,
  trade: z
    .string({ error: "error.trade" })
    .transform(oneLine)
    .pipe(z.string().min(2, "error.trade").max(STORY_TRADE_MAX, "error.trade")),
  countryCode,
  /** The language the worker wrote in. */
  locale: z.enum(STORY_LOCALES, { error: "error.locale" }),
  nameStyle: z.enum(STORY_NAME_STYLES, { error: "error.name_style" }),
  showPhoto: f.bool(),
  consentToPublish: z.preprocess((v) => v === true || v === "on" || v === "true" || v === "1", z.literal(true, { error: "error.consent_required" })),
  lang,
  website: honeypot,
};

/** The story form (POST /stories/submit, multipart; the photo is a separate file part). */
export const storySubmitSchema = z.discriminatedUnion("via", [portalVia.extend(submitFields), checkinVia.extend(submitFields)], { error: "error.generic" });
export type StorySubmitInput = z.output<typeof storySubmitSchema>;

/** The worker changes how the name shows and whether the photo shows. */
export const storyChoicesSchema = z.discriminatedUnion("via", [
  portalVia.extend({ storyId: z.uuid("error.generic"), nameStyle: z.enum(STORY_NAME_STYLES, { error: "error.name_style" }), showPhoto: f.bool(), lang }),
  checkinVia.extend({ storyId: z.uuid("error.generic"), nameStyle: z.enum(STORY_NAME_STYLES, { error: "error.name_style" }), showPhoto: f.bool(), lang }),
]);
export type StoryChoicesInput = z.output<typeof storyChoicesSchema>;

/** The worker agrees to the office's suggested wording, or keeps their own words. */
export const storyConfirmSchema = z.discriminatedUnion("via", [
  portalVia.extend({ storyId: z.uuid("error.generic"), decision: z.enum(["accept", "decline"], { error: "error.generic" }), lang }),
  checkinVia.extend({ storyId: z.uuid("error.generic"), decision: z.enum(["accept", "decline"], { error: "error.generic" }), lang }),
]);
export type StoryConfirmInput = z.output<typeof storyConfirmSchema>;

/** The worker removes their story (text, name and photo are erased at once). */
export const storyWithdrawSchema = z.discriminatedUnion("via", [
  portalVia.extend({ storyId: z.uuid("error.generic"), confirm: z.literal("yes", { error: "error.generic" }), lang }),
  checkinVia.extend({ storyId: z.uuid("error.generic"), confirm: z.literal("yes", { error: "error.generic" }), lang }),
]);
export type StoryWithdrawInput = z.output<typeof storyWithdrawSchema>;

// ---------------------------------------------------------------------------
// Staff (English messages)
// ---------------------------------------------------------------------------

const staffStory = z
  .string({ error: "The story cannot be empty" })
  .transform(tidyReviewText)
  .pipe(z.string().min(STORY_MIN, `The story needs at least ${STORY_MIN} characters`).max(STORY_MAX, `Keep the story under ${STORY_MAX} characters`));

const staffExtra = z.preprocess(
  (v) => (typeof v === "string" ? tidyReviewText(v) || undefined : v),
  z.string().max(STORY_PART_MAX, `Keep this part under ${STORY_PART_MAX} characters`).optional(),
);

/** A trade page slug (checked against the landing-page registry by the service) or "" for none. */
const tradeSlug = z.preprocess(
  (v) => (v === "" || v === null ? undefined : v),
  z
    .string()
    .regex(/^[a-z0-9-]{2,60}$/, "Choose a trade page from the list")
    .optional(),
);

const placementFields = {
  onStoriesPage: f.bool(),
  onTradePage: f.bool(),
  tradeSlug,
  onCountryPage: f.bool(),
  pinned: f.bool(),
};

export const storyPlacementSchema = z.object({ id: z.uuid("Invalid story"), ...placementFields });
export type StoryPlacementInput = z.output<typeof storyPlacementSchema>;

export const storyDecisionSchema = z.object({
  id: z.uuid("Invalid story"),
  decision: z.enum(["approve", "reject"], { error: "Choose approve or reject" }),
  staffNote: z.string().trim().max(STORY_STAFF_NOTE_MAX, `Keep the note under ${STORY_STAFF_NOTE_MAX} characters`).optional(),
  ...placementFields,
});
export type StoryDecisionInput = z.output<typeof storyDecisionSchema>;

const textFields = { story: staffStory, helped: staffExtra, advice: staffExtra };

export const storyTypoSchema = z.object({ id: z.uuid("Invalid story"), ...textFields });
export type StoryTypoInput = z.output<typeof storyTypoSchema>;

export const storyProposeSchema = z.object({
  id: z.uuid("Invalid story"),
  ...textFields,
  ...placementFields,
});
export type StoryProposeInput = z.output<typeof storyProposeSchema>;

export const storyIdSchema = z.object({ id: z.uuid("Invalid story") });

export const storyAskSchema = z.object({
  cvSubmissionId: z.uuid("Invalid CV"),
  kind: z.enum(["ask", "confirm"], { error: "Invalid request" }),
});
export type StoryAskInput = z.output<typeof storyAskSchema>;

/** ?tab= and ?page= of the staff list. */
export const storyTabSchema = z.enum(STORY_TABS);

/** Filters of the public /stories page (whitelisted; anything else is ignored). */
export const publicStoryFiltersSchema = z.object({
  trade: z
    .string()
    .regex(/^[a-z0-9-]{2,60}$/)
    .optional()
    .catch(undefined),
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .transform((v) => v.toUpperCase())
    .optional()
    .catch(undefined),
});
