import type { TranslatedPracticeLocale } from "@/modules/practice-tests/locales";

import type { PrepGuideRegistry } from "../types";
import { PREP_GUIDE_HI } from "./hi";
import { PREP_GUIDE_TE } from "./te";

/** The Hindi and Telugu guides (null when a language has none). Public only once checked (../localise.ts). */
export const PREP_GUIDE_TRANSLATIONS: PrepGuideRegistry = { hi: PREP_GUIDE_HI, te: PREP_GUIDE_TE };

/**
 * "This guide is not yet available in {language}", written in the language asked for. The only translated strings
 * outside the review gate: they are shown only to a visitor who asked for that language and only say that the page
 * is in English. Pending native-speaker review, like the drafts.
 */
export const PREP_LANGUAGE_MISSING: Readonly<Record<TranslatedPracticeLocale, string>> = {
  hi: "यह गाइड अभी {language} में उपलब्ध नहीं है। इसे अंग्रेज़ी में दिखाया जा रहा है।",
  te: "ఈ గైడ్ ఇంకా {language}లో అందుబాటులో లేదు. దీన్ని ఇంగ్లీష్‌లో చూపిస్తున్నాం.",
};
