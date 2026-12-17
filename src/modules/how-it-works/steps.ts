import { HardHat, LifeBuoy, MessagesSquare, Plane, Send, Stamp, Stethoscope, type LucideIcon } from "lucide-react";

import { isLocale, type Locale } from "@/i18n/config";

/**
 * The seven steps of a worker's journey with Venkat Sai (client-safe): the order, an icon, how many "what to keep
 * ready" lines each has in worker-journey.json and the existing pages each step links to. The words live in
 * src/i18n/messages/<locale>/worker-journey.json (editable in Website text, scope worker-journey). Every link is
 * shown only while the page it leads to is switched on (the caller filters them).
 */

export const HOW_IT_WORKS_PATH = "/how-it-works";

export const JOURNEY_STEP_KEYS = ["apply", "trade_test", "interview", "medical", "visa", "travel", "support_abroad"] as const;
export type JourneyStepKey = (typeof JOURNEY_STEP_KEYS)[number];

/** A related page: `lang` marks pages that take `?lang=en|hi|te`; `external` an official site (opens in a new tab). */
export type JourneyLink = { id: string; href: string; lang?: boolean; external?: boolean };

export type JourneyStep = { key: JourneyStepKey; icon: LucideIcon; ready: number; links: readonly JourneyLink[] };

const BEFORE_YOU_FLY: JourneyLink = { id: "before_you_fly", href: "/before-you-fly" };

export const JOURNEY_STEPS: readonly JourneyStep[] = [
  {
    key: "apply",
    icon: Send,
    ready: 3,
    links: [
      { id: "send_cv", href: "/send-cv" },
      { id: "jobs", href: "/jobs" },
    ],
  },
  {
    key: "trade_test",
    icon: HardHat,
    ready: 3,
    links: [
      { id: "book_test", href: "/book?kind=trade_test" },
      { id: "practice_tests", href: "/practice-tests", lang: true },
    ],
  },
  {
    key: "interview",
    icon: MessagesSquare,
    ready: 3,
    links: [
      { id: "prepare", href: "/prepare", lang: true },
      { id: "work_english", href: "/tools/english-for-work", lang: true },
    ],
  },
  { key: "medical", icon: Stethoscope, ready: 3, links: [BEFORE_YOU_FLY] },
  {
    key: "visa",
    icon: Stamp,
    ready: 3,
    links: [
      { id: "offer_check", href: "/check-my-offer", lang: true },
      { id: "ecr", href: "/tools/emigration-clearance", lang: true },
      { id: "emigrate", href: "https://emigrate.gov.in", external: true },
    ],
  },
  {
    key: "travel",
    icon: Plane,
    ready: 3,
    links: [BEFORE_YOU_FLY, { id: "tools", href: "/tools", lang: true }],
  },
  {
    key: "support_abroad",
    icon: LifeBuoy,
    ready: 3,
    links: [
      { id: "need_help", href: "/talent/need-help" },
      { id: "safe_recruitment", href: "/safe-recruitment", lang: true },
      { id: "madad", href: "https://madad.gov.in", external: true },
      { id: "stories", href: "/stories", lang: true },
    ],
  },
];

/** The journey has English, Hindi and Telugu; the homepage in Odia or Arabic keeps its previous section. */
export function isJourneyLocale(locale: string | null | undefined): locale is Locale {
  return isLocale(locale);
}

/** The address of a related page in the reader's language (English and pages without `?lang=` keep the bare path). */
export function journeyLinkHref(link: JourneyLink, locale: Locale): string {
  if (!link.lang || locale === "en") return link.href;
  return `${link.href}${link.href.includes("?") ? "&" : "?"}lang=${locale}`;
}
