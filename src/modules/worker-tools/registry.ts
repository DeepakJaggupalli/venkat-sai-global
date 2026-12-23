import {
  BookOpenCheck,
  BookA,
  CalendarCheck,
  ClipboardCheck,
  Clock,
  Coins,
  FileSearch,
  FileText,
  FileUp,
  Languages,
  type LucideIcon,
  MessageSquareQuote,
  PhoneCall,
  PiggyBank,
  Camera,
  Smartphone,
  Scale,
  Plane,
  ShieldCheck,
  Stamp,
  UserPlus,
} from "lucide-react";

/**
 * The worker tools hub (client-safe, static): routes of the three worker-tools pages and the one list of every free
 * tool for workers already on the site. A card's switch is never stored here: the page keeps a card only while
 * `featureForPath(href)` is on (the rule the public layout uses for every link).
 */

export const WORKER_TOOLS_PATH = "/tools";
export const ECR_CHECKER_PATH = "/tools/emigration-clearance";
export const TIME_CONVERTER_PATH = "/tools/time-converter";
export const CURRENCY_CONVERTER_PATH = "/tools/currency-converter";
export const ENGLISH_FOR_WORK_PATH = "/tools/english-for-work";
export const SAVINGS_PLANNER_PATH = "/tools/savings-planner";
export const PHOTO_CHECKER_PATH = "/tools/photo-checker";
export const COMPARE_OFFERS_PATH = "/tools/compare-offers";
export const CV_MAKER_PATH = "/tools/cv-maker";
export const APP_PAGE_PATH = "/app";

export const WORKER_TOOL_GROUPS = ["check", "prepare", "apply"] as const;
export type WorkerToolGroup = (typeof WORKER_TOOL_GROUPS)[number];

export type WorkerTool = {
  /** Also the i18n key: `tool.<id>.title` / `tool.<id>.text` in the worker-tools namespace. */
  id: string;
  href: string;
  icon: LucideIcon;
  group: WorkerToolGroup;
  /** The page takes `?lang=en|hi|te`, so the card keeps the visitor's language. */
  lang: boolean;
};

export const WORKER_TOOLS = [
  { id: "ecr", href: ECR_CHECKER_PATH, icon: Stamp, group: "check", lang: true },
  { id: "offer_check", href: "/check-my-offer", icon: FileSearch, group: "check", lang: true },
  { id: "compare_offers", href: COMPARE_OFFERS_PATH, icon: Scale, group: "check", lang: true },
  { id: "app", href: APP_PAGE_PATH, icon: Smartphone, group: "prepare", lang: true },
  { id: "verify_staff", href: "/verify-staff", icon: ShieldCheck, group: "check", lang: true },
  { id: "currency", href: CURRENCY_CONVERTER_PATH, icon: Coins, group: "check", lang: true },
  { id: "time", href: TIME_CONVERTER_PATH, icon: Clock, group: "check", lang: true },
  { id: "photo_check", href: PHOTO_CHECKER_PATH, icon: Camera, group: "check", lang: true },
  { id: "before_you_fly", href: "/before-you-fly", icon: Plane, group: "check", lang: false },
  { id: "practice_tests", href: "/practice-tests", icon: ClipboardCheck, group: "prepare", lang: true },
  { id: "prepare", href: "/prepare", icon: BookOpenCheck, group: "prepare", lang: true },
  { id: "arabic", href: "/arabic-for-work", icon: Languages, group: "prepare", lang: false },
  { id: "work_english", href: ENGLISH_FOR_WORK_PATH, icon: BookA, group: "prepare", lang: true },
  { id: "savings", href: SAVINGS_PLANNER_PATH, icon: PiggyBank, group: "prepare", lang: true },
  { id: "stories", href: "/stories", icon: MessageSquareQuote, group: "prepare", lang: true },
  { id: "send_cv", href: "/send-cv", icon: FileUp, group: "apply", lang: false },
  { id: "cv_maker", href: CV_MAKER_PATH, icon: FileText, group: "apply", lang: true },
  { id: "book", href: "/book", icon: CalendarCheck, group: "apply", lang: false },
  { id: "call_back", href: "/call-back", icon: PhoneCall, group: "apply", lang: false },
  { id: "refer", href: "/refer", icon: UserPlus, group: "apply", lang: false },
] as const satisfies readonly WorkerTool[];

export type WorkerToolId = (typeof WORKER_TOOLS)[number]["id"];

/**
 * Print rules shared by the three pages (scoped to the page wrapper id): no site header or footer, breadcrumbs,
 * language switch or buttons; radio pills print only the chosen answer; official links print their address.
 */
export function toolsPrintCss(rootId: string): string {
  const r = `#${rootId}`;
  return `@media print {
  @page { margin: 12mm; }
  :has(> #main-content) > :not(#main-content) { display: none !important; }
  ${r} nav[aria-label="Breadcrumb"], ${r} [data-testid="language-switch"], ${r} [data-testid="print-page"], ${r} [data-print="hide"] { display: none !important; }
  ${r} > section { padding: 12px 0 0 !important; background: none !important; }
  ${r} fieldset label:not(:has(input:checked)) { display: none !important; }
  ${r} fieldset label:has(input:checked) { background: none !important; color: #000 !important; border: 2px solid #000 !important; font-weight: 700; }
  ${r} fieldset, ${r} li, ${r} article { break-inside: avoid; }
  ${r} h2, ${r} h3 { break-after: avoid; }
  ${r} a[href^="http"]::after { content: " (" attr(href) ")"; font-size: 10px; }
}`;
}
