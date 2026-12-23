/**
 * Venkat Sai Global's own tool icons for the worker tools hub (client-safe), drawn with the trade icons' helper on the
 * same grid (24 x 24, 2px round stroke, currentColor), so they match the trade icons and the lucide icons around
 * them. Original paths: see README.md for the drawing rules.
 */
import { drawIcon } from "../trade-icons/icons";

/** ECR check: a passport with an entry stamp. */
export const ToolEcrIcon = drawIcon("tool-ecr", [
  ["rect", { x: 5, y: 2, width: 14, height: 20, rx: 2 }],
  ["circle", { cx: 12, cy: 10, r: 3.5 }],
  ["path", { d: "M10.5 10l1 1 2-2" }],
  ["path", { d: "M9 16.5h6M10 19h4" }],
]);

/** Check my offer: an offer letter with a ticked seal. */
export const ToolOfferCheckIcon = drawIcon("tool-offer-check", [
  ["rect", { x: 4, y: 2, width: 16, height: 20, rx: 2 }],
  ["path", { d: "M8 7h8M8 10.5h5" }],
  ["circle", { cx: 14.5, cy: 16, r: 3 }],
  ["path", { d: "M13.3 16l.9.9 1.6-1.7" }],
]);

/** Compare offers: two offer letters side by side with an equals sign. */
export const ToolCompareOffersIcon = drawIcon("tool-compare-offers", [
  ["rect", { x: 2, y: 4, width: 8, height: 16, rx: 1.5 }],
  ["rect", { x: 14, y: 4, width: 8, height: 16, rx: 1.5 }],
  ["path", { d: "M4.5 8h3M4.5 11h3M16.5 8h3M16.5 11h3" }],
  ["path", { d: "M11 10.5h2M11 13.5h2" }],
]);

/** Verify our staff: a staff ID card with a tick. */
export const ToolVerifyStaffIcon = drawIcon("tool-verify-staff", [
  ["rect", { x: 2, y: 5, width: 20, height: 14, rx: 2 }],
  ["circle", { cx: 8, cy: 10.5, r: 2 }],
  ["path", { d: "M5 16a3 3 0 0 1 6 0" }],
  ["path", { d: "M14 12l2 2 3.5-4" }],
]);

/** Currency converter: two coins with arrows between them. */
export const ToolCurrencyIcon = drawIcon("tool-currency", [
  ["circle", { cx: 7, cy: 7, r: 4.5 }],
  ["circle", { cx: 17, cy: 17, r: 4.5 }],
  ["path", { d: "M13 5h3.5A2.5 2.5 0 0 1 19 7.5V10M17 8l2 2 2-2" }],
  ["path", { d: "M11 19H7.5A2.5 2.5 0 0 1 5 16.5V14M3 16l2-2 2 2" }],
]);

/** Time converter: two clocks, here and there, joined by a dotted line. */
export const ToolTimeIcon = drawIcon("tool-time", [
  ["circle", { cx: 7, cy: 7, r: 4.5 }],
  ["circle", { cx: 17, cy: 17, r: 4.5 }],
  ["path", { d: "M7 5v2h1.5M17 15v2h1.5" }],
  ["path", { d: "M11.5 11.5h.01M12.5 12.5h.01" }],
]);

/** Photo checker: a passport photo (head and shoulders) with a tick beside it. */
export const ToolPhotoCheckIcon = drawIcon("tool-photo-check", [
  ["rect", { x: 2, y: 3, width: 13, height: 18, rx: 2 }],
  ["circle", { cx: 8.5, cy: 10, r: 2.75 }],
  ["path", { d: "M4.5 21a4 4 0 0 1 8 0" }],
  ["path", { d: "M16.5 8l2 2 3.5-4" }],
]);

/** Before you fly: an upright travel suitcase on wheels. */
export const ToolBeforeYouFlyIcon = drawIcon("tool-before-you-fly", [
  ["rect", { x: 6, y: 6, width: 12, height: 14, rx: 2 }],
  ["path", { d: "M10 6V3h4v3" }],
  ["path", { d: "M10 10v6M14 10v6" }],
  ["path", { d: "M9 20v1M15 20v1" }],
]);

/** English for work: a speech bubble with the letter A. */
export const ToolWorkEnglishIcon = drawIcon("tool-work-english", [
  ["path", { d: "M5 3h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-4 4v-4H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" }],
  ["path", { d: "M9 13l3-6.5 3 6.5" }],
  ["path", { d: "M10 11h4" }],
]);

/** CV maker: a CV page with a portrait and lines, and a pencil. */
export const ToolCvMakerIcon = drawIcon("tool-cv-maker", [
  ["rect", { x: 3, y: 2, width: 12, height: 20, rx: 2 }],
  ["circle", { cx: 9, cy: 8, r: 2.5 }],
  ["path", { d: "M6 14h6M6 18h4" }],
  ["path", { d: "M19.5 9 16 12.5V15h2.5l3.5-3.5z" }],
]);
