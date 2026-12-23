import { AGENCIES_ORIGINAL, CONTACT_ORIGINAL, EMPLOYERS_ORIGINAL, FAQS_ORIGINAL, INSTITUTIONS_ORIGINAL, PARTNERS_ORIGINAL } from "@/content/page-text";
import { PUBLIC_TEXT_LOCALES, PUBLIC_TEXT_SCOPE_RE, type PublicTextLocale } from "@/db/schema/public-text";

/**
 * Which public text staff can replace on /admin/content/text (client-safe: no server imports).
 *
 * Three kinds of scope:
 *  - "namespace": a message catalogue read by a public page through its translator (getT, getMarketingT, getSafetyT,
 *    getStaffCheckT, getCallbackT, getOfferCheckT, getWorkerToolsT). Every key of the catalogue can be overridden in
 *    English, Hindi and Telugu; the code text in src/i18n/messages stays the fallback.
 *  - "hero": the heading block (PageHero) of an English-only public page, scope "page:<path>". `original` is the plain
 *    text the page passes to PageHero today: an override is used only while the page still passes exactly that text,
 *    so a code change (or a second wording on the same page, e.g. /send-cv for one job) never shows a stale override.
 *    Keep `original` in step with the page when its hero text changes in code.
 *  - "body": the whole designed text of an English page, scope "page:<path>" (the landing pages, Contact, FAQs), with
 *    its own switch. `original` comes from src/content/page-text, the same constants the page renders, so it cannot
 *    drift. A path has a hero scope or a body scope, never both (body scopes carry their own `hero.*` keys).
 *
 * The list is explicit on purpose: each scope has a page label and a public path.
 */

export const PUBLIC_TEXT_ADMIN_PATH = "/admin/content/text";

export const EDITABLE_NAMESPACES = ["public-marketing", "public-safety", "staff-check", "worker-callback", "worker-tools", "offer-check", "talent-jobs", "talent-training", "worker-english", "country-guides", "worker-time", "worker-money", "worker-journey", "worker-compare", "worker-questions", "worker-offline", "worker-cv-maker", "worker-telegram", "worker-care", "worker-scanner"] as const;
export type EditableNamespace = (typeof EDITABLE_NAMESPACES)[number];

export const HERO_KEYS = ["hero.eyebrow", "hero.title", "hero.intro"] as const;
export type HeroKey = (typeof HERO_KEYS)[number];

type ScopeBase = {
  label: string;
  /** The page to open (and to preview). */
  path: string;
  /** Every public page that shows this text (revalidated after publish and revert). */
  paths: readonly string[];
  /** Shown to staff under the label. */
  note?: string;
};

export type NamespaceScope = ScopeBase & { kind: "namespace"; scope: EditableNamespace };
export type HeroScope = ScopeBase & { kind: "hero"; scope: `page:${string}`; original: Partial<Record<HeroKey, string>> };
export type BodyFeature = "site.text_overrides_landing" | "site.text_overrides_help_pages";
export type BodyScope = ScopeBase & { kind: "body"; scope: `page:${string}`; original: Readonly<Record<string, string>>; feature: BodyFeature };
export type EditableScope = NamespaceScope | HeroScope | BodyScope;

const OTHER_LANGUAGES_NOTE = "Odia and Arabic visitors keep the original text.";

export const NAMESPACE_SCOPES: readonly NamespaceScope[] = [
  { kind: "namespace", scope: "public-marketing", label: "Homepage and For candidates", path: "/", paths: ["/", "/candidates"], note: `The designed sections of the homepage. The homepage hero and CMS sections are edited in Content. ${OTHER_LANGUAGES_NOTE}` },
  { kind: "namespace", scope: "public-safety", label: "We never charge candidates", path: "/safe-recruitment", paths: ["/safe-recruitment", "/verify-staff"], note: `Also the promise and warning signs on Verify our staff. ${OTHER_LANGUAGES_NOTE}` },
  { kind: "namespace", scope: "staff-check", label: "Verify our staff", path: "/verify-staff", paths: ["/verify-staff"] },
  { kind: "namespace", scope: "worker-callback", label: "Ask for a call back", path: "/call-back", paths: ["/call-back"] },
  { kind: "namespace", scope: "worker-tools", label: "Worker tools", path: "/tools", paths: ["/tools", "/tools/emigration-clearance", "/tools/currency-converter"] },
  { kind: "namespace", scope: "offer-check", label: "Check my offer", path: "/check-my-offer", paths: ["/check-my-offer"] },
  { kind: "namespace", scope: "talent-jobs", label: "Jobs", path: "/jobs", paths: ["/jobs"], note: "The public job list and job pages. The same text shows on the job pages of the People Portal." },
  { kind: "namespace", scope: "talent-training", label: "Training and certificate check", path: "/training", paths: ["/training", "/verify-certificate"], note: "The same text shows on the training pages of the People Portal." },
  // Wave 9: worker guides (each page's translator wraps its code text with overrideT).
  { kind: "namespace", scope: "worker-english", label: "English for work", path: "/tools/english-for-work", paths: ["/tools/english-for-work"], note: "The page text around the word lists. The words and their meanings are checked content and are not edited here." },
  { kind: "namespace", scope: "country-guides", label: "Practical guide on Gulf country pages", path: "/jobs-abroad/uae", paths: ["/jobs-abroad/uae", "/jobs-abroad/saudi-arabia", "/jobs-abroad/qatar", "/jobs-abroad/kuwait", "/jobs-abroad/oman", "/jobs-abroad/bahrain"], note: "Shared by every Gulf country page. Facts about a country (weekend days, rules, official links) come with their sources and are not edited here." },
  { kind: "namespace", scope: "worker-time", label: "India and Gulf time converter", path: "/tools/time-converter", paths: ["/tools/time-converter"] },
  // Wave 10: worker money and photo tools, and the how it works journey (each translator wraps its code text with overrideT).
  { kind: "namespace", scope: "worker-money", label: "Savings planner and photo checker", path: "/tools/savings-planner", paths: ["/tools/savings-planner", "/tools/photo-checker"], note: "The exchange rates are set on Offer checker and the photo sizes in Settings, not here." },
  { kind: "namespace", scope: "worker-journey", label: "How it works (journey steps)", path: "/how-it-works", paths: ["/how-it-works", "/"], note: "The same steps show on the homepage workers section and on the People Portal home. Odia and Arabic visitors see English." },
  // Wave 11: compare two job offers and questions from workers (each translator wraps its code text with overrideT).
  { kind: "namespace", scope: "worker-compare", label: "Compare two job offers", path: "/tools/compare-offers", paths: ["/tools/compare-offers"], note: "The exchange rates are set on Offer checker. The same words show on Compare saved jobs in the People Portal. Odia and Arabic visitors see English." },
  { kind: "namespace", scope: "worker-questions", label: "Questions from workers (page words)", path: "/faqs/workers", paths: ["/faqs/workers"], note: "The page words around the questions. The questions and answers themselves are written by staff on Worker questions. Odia and Arabic visitors see English." },
  { kind: "namespace", scope: "worker-offline", label: "Get the app and offline tools", path: "/app", paths: ["/app", "/offline"], note: "Also the Install app button and the Save for offline card on Worker tools. Odia and Arabic visitors see English." },
  // Wave 15: the free CV maker (its translator wraps the code text with overrideT).
  { kind: "namespace", scope: "worker-cv-maker", label: "Free CV maker", path: "/tools/cv-maker", paths: ["/tools/cv-maker"], note: "The same words show on the CV maker in the People Portal. The words printed on the PDF CV are not edited here. Odia and Arabic visitors see English." },
  // Wave 16: the Telegram job alerts bot, care after flying and the document scanner (their translators wrap the code text with overrideT).
  { kind: "namespace", scope: "worker-telegram", label: "Telegram job alerts (bot messages and link)", path: "/requirements", paths: ["/requirements", "/talent/alerts"], note: "The messages the Telegram bot sends (welcome, questions, confirmations and the job alerts) and the Get job alerts on Telegram link on Latest requirements and the People Portal alerts page. The no-fee line in each alert comes from Social captions. Changing stopWords does not change which words stop the alerts: stop, /stop and the Hindi and Telugu stop words in the code always work." },
  { kind: "namespace", scope: "worker-care", label: "Care after flying (worker check-ins)", path: "/talent", paths: ["/talent"], note: "The words of the private care check-in page each worker opens from their own link, the care card on the People Portal home, the help numbers heading and the phone notification. The official help numbers are sourced content and the office line is set in Settings; neither is edited here. Odia and Arabic visitors see English." },
  { kind: "namespace", scope: "worker-scanner", label: "Document scanner", path: "/send-cv/documents", paths: ["/send-cv/documents"], note: "The scanner's words wherever workers upload papers: Send your CV documents, the private document links and the People Portal profile, travel and document request pages. Shown only while the scanner is switched on. Odia and Arabic visitors see English." },
];

function hero(path: string, label: string, original: Partial<Record<HeroKey, string>>): HeroScope {
  return { kind: "hero", scope: `page:${path}`, label, path, paths: [path], original };
}

export const HERO_SCOPES: readonly HeroScope[] = [
  hero("/services", "Services", {
    "hero.eyebrow": "What we do",
    "hero.title": "Overseas jobs, trade training and manpower supply",
    "hero.intro": "From our centre in Autonagar, Gajuwaka, Visakhapatnam, we train and test tradespeople, send them to jobs abroad and supply skilled teams to companies.",
  }),
  hero("/industries", "Industries", {
    "hero.eyebrow": "Industries",
    "hero.title": "Skilled people for the industries that build",
    "hero.intro": "Explore the sectors we work with, the roles employers ask for and the skills that open doors.",
  }),
  hero("/global-reach", "Global reach", {
    "hero.eyebrow": "Global reach",
    "hero.title": "From Visakhapatnam to the world",
    "hero.intro":
      "Country guides for the destinations we recruit for — the industries hiring, the documents candidates are usually asked for, and employment guidance that is reviewed and sourced.",
  }),
  hero("/jobs-abroad", "Jobs abroad", { "hero.eyebrow": "Jobs abroad", "hero.title": "Overseas jobs for Indian workers" }),
  hero("/trade-jobs", "Jobs by trade", { "hero.eyebrow": "Trade jobs abroad", "hero.title": "Overseas jobs by trade" }),
  hero("/requirements", "Latest requirements", {
    "hero.eyebrow": "Jobs abroad",
    "hero.title": "Latest requirements",
    "hero.intro": "Current requirements from our overseas employers. Send your CV and trade, or message us on WhatsApp, and our team will call you. We never charge candidates to apply.",
  }),
  hero("/send-cv", "Send your CV", {
    "hero.eyebrow": "Jobs abroad",
    "hero.title": "Apply for jobs abroad",
    "hero.intro": "Only your name, mobile number and trade are needed. Add your CV now, or send it later on WhatsApp. No account needed.",
  }),
  hero("/send-cv/documents", "Send your CV: documents", {
    "hero.eyebrow": "Send your CV",
    "hero.title": "Add your documents",
    "hero.intro": "Certificates, licences, passport pages and a photo help us put your CV forward faster. Upload one file at a time. This step is optional.",
  }),
  hero("/status", "Check your CV status", {
    "hero.eyebrow": "Jobs abroad",
    "hero.title": "Check your CV status",
    "hero.intro": "Enter the mobile number you gave us and your reference to see where your application is.",
  }),
  hero("/book", "Book a trade test or training seat", {
    "hero.eyebrow": "Trade tests and training",
    "hero.title": "Book your seat",
    "hero.intro": "Choose a date and book a trade test or training seat in one minute. No account needed. Travel agencies and companies can book several seats at once.",
  }),
  hero("/internships", "Internships", { "hero.eyebrow": "Internships", "hero.title": "Internships with Venkat Sai" }),
  hero("/resume-service", "Resume service", {
    "hero.eyebrow": "Resume service",
    "hero.title": "Prepare my resume",
    "hero.intro":
      "Send us your details and we prepare a neat, professional resume in Word and PDF, in the format overseas employers and agents expect: photo, personal details, passport details and your experience abroad and in India.",
  }),
  hero("/refer", "Refer a friend", { "hero.eyebrow": "Refer a friend", "hero.title": "Refer a friend" }),
  hero("/employers/request", "Employers: submit a requirement", {
    "hero.eyebrow": "For employers",
    "hero.title": "Submit your workforce requirement",
    "hero.intro": "Tell us the roles, numbers and timelines. Our team reviews every requirement and contacts you to agree the plan. No account is needed.",
  }),
  hero("/requirements/submit", "Employers: post a requirement", {
    "hero.eyebrow": "Employers",
    "hero.title": "Post a requirement",
    "hero.intro": "Send us your requirement poster and contact details. We call you, check the details and then publish it. No account needed.",
  }),
];

const LANDING_NOTE =
  "The whole page below the menu: heading, buttons, steps, cards, who can join and the closing band. The questions come from Content, FAQs and the portal tour from the portal's How to use guide.";

function body(path: string, label: string, original: Readonly<Record<string, string>>, feature: BodyFeature, note: string): BodyScope {
  return { kind: "body", scope: `page:${path}`, label, path, paths: [path], original, feature, note };
}

// Wave 17: the body text of the landing pages and the headings on Contact and FAQs (not in HERO_BY_PATH: PageHero ignores them).
export const BODY_SCOPES: readonly BodyScope[] = [
  body("/employers", "For employers", EMPLOYERS_ORIGINAL, "site.text_overrides_landing", `${LANDING_NOTE} The hiring model names and the enquiry form are not edited here.`),
  body("/partners", "For recruitment partners", PARTNERS_ORIGINAL, "site.text_overrides_landing", `${LANDING_NOTE} Also the verification and commercial terms sections.`),
  body("/agencies", "For travel agencies", AGENCIES_ORIGINAL, "site.text_overrides_landing", `${LANDING_NOTE} The manpower section is shared with the homepage and is not edited here.`),
  body("/institutions", "For institutions", INSTITUTIONS_ORIGINAL, "site.text_overrides_landing", LANDING_NOTE),
  body("/contact", "Contact us", CONTACT_ORIGINAL, "site.text_overrides_help_pages", "The headings of the page. The address, phone numbers and office hours come from Settings."),
  body("/faqs", "FAQs", FAQS_ORIGINAL, "site.text_overrides_help_pages", "The headings and help texts of the page. The questions, answers and audience names are written in Content, FAQs."),
];

export const EDITABLE_SCOPES: readonly EditableScope[] = [...NAMESPACE_SCOPES, ...HERO_SCOPES, ...BODY_SCOPES];

const BY_SCOPE = new Map<string, EditableScope>(EDITABLE_SCOPES.map((s) => [s.scope, s]));
const HERO_BY_PATH = new Map<string, HeroScope>(HERO_SCOPES.map((s) => [s.path, s]));

export function findScope(scope: string): EditableScope | null {
  return BY_SCOPE.get(scope) ?? null;
}

export function isEditableNamespace(value: string): value is EditableNamespace {
  return (EDITABLE_NAMESPACES as readonly string[]).includes(value);
}

export function isTextLocale(value: string): value is PublicTextLocale {
  return (PUBLIC_TEXT_LOCALES as readonly string[]).includes(value);
}

/** The hero scope of a public path ("/services", "/services?x=1", "/services/"), or null. */
export function heroScopeForPath(path: string | null | undefined): HeroScope | null {
  if (!path) return null;
  const bare = path.split(/[?#]/)[0]!.replace(/(.)\/+$/, "$1");
  return HERO_BY_PATH.get(bare) ?? null;
}

/** The `[scope]` route param: encodeURIComponent of the scope (a raw scope is accepted too). Null when not editable. */
export function scopeFromParam(param: string): EditableScope | null {
  let scope = param;
  if (!PUBLIC_TEXT_SCOPE_RE.test(scope)) {
    try {
      scope = decodeURIComponent(param);
    } catch {
      return null;
    }
  }
  return PUBLIC_TEXT_SCOPE_RE.test(scope) ? findScope(scope) : null;
}

export function scopeHref(scope: string, query?: Record<string, string | undefined>): string {
  const params = new URLSearchParams(Object.entries(query ?? {}).filter((e): e is [string, string] => Boolean(e[1])));
  const qs = params.toString();
  return `${PUBLIC_TEXT_ADMIN_PATH}/${encodeURIComponent(scope)}${qs ? `?${qs}` : ""}`;
}

export function historyHref(scope: string, key?: string): string {
  return `${PUBLIC_TEXT_ADMIN_PATH}/${encodeURIComponent(scope)}/history${key ? `?key=${encodeURIComponent(key)}` : ""}`;
}

/** Page section of a key: its first segment ("hero.title" → "hero"). */
export function keySection(key: string): string {
  return key.split(".")[0] ?? key;
}

/** Readable names of the sections of body scopes (the first part of the key); other scopes show the raw section. */
const BODY_SECTION_LABELS: Readonly<Record<string, string>> = {
  hero: "Heading",
  primary: "Main button",
  secondary: "Second button",
  highlights: "Highlights",
  steps: "How it works",
  benefits: "Why us cards",
  eligible: "Who can join",
  section: "Own sections",
  cta: "Closing band",
  labels: "Small labels",
  breadcrumb: "Breadcrumb",
  details: "Contact details",
  quick: "Quick links",
  map: "Map",
  tabs: "Audience tabs",
  empty: "No questions yet",
  help: "Still have a question",
};

export function sectionLabel(entry: EditableScope, section: string): string {
  return entry.kind === "body" ? (BODY_SECTION_LABELS[section] ?? section) : section;
}

/** public-safety keys that state the promise itself (title, page description, the promise list), besides the "fee" keys. */
const NO_FEE_PROMISE_KEY_RE = /^(meta\.title|meta\.description|hero\.title|hero\.description|promise\..+)$/;

/** Body text that states the no-fee promise ("never charged", "no fees from candidates", "must not collect any payment"). */
const NO_FEE_BODY_RE = /never charged|no fees? from candidates|placement fee|collect any payment/i;

/**
 * Keys that carry the promise that candidates never pay a fee (public-safety keys containing "fee", plus the promise
 * lines themselves; on body scopes the lines that state it and the title of their card, e.g. "Fair to candidates"):
 * the wording can change, the text can never be blank, and staff are reminded to keep the promise.
 */
export function isLockedKey(scope: string, key: string): boolean {
  if (scope === "public-safety") return /fee/i.test(key) || NO_FEE_PROMISE_KEY_RE.test(key);
  const entry = BY_SCOPE.get(scope);
  if (entry?.kind !== "body") return false;
  const promise = (k: string) => NO_FEE_BODY_RE.test(entry.original[k] ?? "");
  return promise(key) || (key.endsWith(".title") && promise(key.replace(/\.title$/, ".description")));
}

/** The `{name}` placeholders of a text, sorted and unique. */
export function placeholdersOf(text: string): string[] {
  return [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort();
}
