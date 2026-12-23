/**
 * Venkat Sai Global's own trade icons (client-safe). Each one shows the trade's signature tool or action, drawn on
 * lucide's grid (24 x 24, 2px round stroke, currentColor) so it is a `LucideIcon` and sits next to lucide icons with
 * the same weight. Original paths: see README.md for the drawing rules.
 */
import { createLucideIcon, type LucideIcon, type SVGAttributes } from "lucide-react";

type Shape = readonly [tag: "path" | "circle" | "rect", attributes: SVGAttributes];

/** One icon from its shapes (React keys added by position). Also draws the tool icons (`../tool-icons`). */
export function drawIcon(name: string, shapes: readonly Shape[]): LucideIcon {
  return createLucideIcon(
    name,
    shapes.map(([tag, attributes], i) => [tag, { ...attributes, key: `${name}-${i}` }]),
  );
}

/** Welder: electrode holder striking an arc on a plate, with sparks. */
export const TradeWelderIcon = drawIcon("trade-welder", [
  ["path", { d: "M3 20h18" }],
  ["path", { d: "M21 3l-4 4" }],
  ["path", { d: "M15 5l4 4-3 3-4-4z" }],
  ["path", { d: "M14 10l-5 5" }],
  ["path", { d: "M9 15l-1 2.5h2L9 20" }],
  ["path", { d: "M5.5 13.5 4 12.5M5 17.5H3.5M12.5 16.5l1.5-1" }],
]);

/** Pipe fitter: a pipe elbow with two flanges. */
export const TradePipeFitterIcon = drawIcon("trade-pipe-fitter", [
  ["path", { d: "M3 6h9a6 6 0 0 1 6 6v9" }],
  ["path", { d: "M3 12h9v9" }],
  ["path", { d: "M7 4.5v9" }],
  ["path", { d: "M10.5 17h9" }],
]);

/** Fabricator: an angle grinder (disc, body and side handle). */
export const TradeFabricatorIcon = drawIcon("trade-fabricator", [
  ["circle", { cx: 7, cy: 17, r: 4 }],
  ["path", { d: "M7 17h.01" }],
  ["path", { d: "M9 12l6-6a2 2 0 0 1 3 3l-6 6" }],
  ["path", { d: "M12 9 9 6" }],
]);

/** Structural fitter: an I-beam joined with a bolted splice plate. */
export const TradeStructuralFitterIcon = drawIcon("trade-structural-fitter", [
  ["path", { d: "M4 4h16M4 20h16" }],
  ["path", { d: "M12 4v5M12 15v5" }],
  ["rect", { x: 8, y: 9, width: 8, height: 6, rx: 1 }],
  ["path", { d: "M10 12h.01M14 12h.01" }],
]);

/** Electrician: a wall socket plate with a current bolt. */
export const TradeElectricianIcon = drawIcon("trade-electrician", [
  ["rect", { x: 3, y: 3, width: 18, height: 18, rx: 4 }],
  ["path", { d: "M13 6.5 9.5 12h5L11 17.5" }],
]);

/** Rigger: a crane hook under its block and wire rope. */
export const TradeRiggerIcon = drawIcon("trade-rigger", [
  ["path", { d: "M12 2.5V6" }],
  ["rect", { x: 9, y: 6, width: 6, height: 5, rx: 1.5 }],
  ["path", { d: "M12 8.5h.01" }],
  ["path", { d: "M12 11v5a3 3 0 0 1-6 0v-1" }],
]);

/** Scaffolder: a scaffold bay (standards, ledgers, a brace and base plates). */
export const TradeScaffolderIcon = drawIcon("trade-scaffolder", [
  ["path", { d: "M5 3v18M19 3v18" }],
  ["path", { d: "M5 8h14M5 15h14" }],
  ["path", { d: "M5 15l14-7" }],
  ["path", { d: "M3 21h4M17 21h4" }],
]);

/** Plumber: a wall tap with a drop. */
export const TradePlumberIcon = drawIcon("trade-plumber", [
  ["path", { d: "M3 5v8" }],
  ["path", { d: "M3 7h10a5 5 0 0 1 5 5v2h-4v-2a1 1 0 0 0-1-1H3" }],
  ["path", { d: "M9 7V4M7 4h4" }],
  ["path", { d: "M16 17.5c.8 1 1.5 1.8 1.5 2.5a1.5 1.5 0 0 1-3 0c0-.7.7-1.5 1.5-2.5z" }],
]);

/** Driver: a steering wheel. */
export const TradeDriverIcon = drawIcon("trade-driver", [
  ["circle", { cx: 12, cy: 12, r: 9 }],
  ["circle", { cx: 12, cy: 12, r: 2.5 }],
  ["path", { d: "M3 12h6.5M14.5 12H21" }],
  ["path", { d: "M12 14.5V21" }],
]);

/** Helper: a wheelbarrow. */
export const TradeGeneralHelperIcon = drawIcon("trade-general-helper", [
  ["path", { d: "M3 6h12l-2 6H5z" }],
  ["circle", { cx: 7, cy: 17, r: 3 }],
  ["path", { d: "M7 12v2" }],
  ["path", { d: "M13 12h8" }],
  ["path", { d: "M15 12v6.5" }],
]);

/** Carpenter: a hand saw. */
export const TradeCarpenterIcon = drawIcon("trade-carpenter", [
  ["path", { d: "M16 8H5l-2 8 1.5 1.5L6 16l1.5 1.5L9 16l1.5 1.5L12 16l1.5 1.5L15 16h1" }],
  ["path", { d: "M16 7h3a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-3z" }],
  ["path", { d: "M18.5 10v4" }],
]);

/** Mason: a brick wall with a trowel. */
export const TradeMasonIcon = drawIcon("trade-mason", [
  ["rect", { x: 3, y: 13, width: 18, height: 8, rx: 1 }],
  ["path", { d: "M3 17h18" }],
  ["path", { d: "M9 13v4M15 13v4M6 17v4M12 17v4M18 17v4" }],
  ["path", { d: "M5 10l6-3 4 3z" }],
  ["path", { d: "M12 7.5 14 5h5" }],
]);

/** Steel fixer: a rebar mesh with wire ties at the crossings. */
export const TradeSteelFixerIcon = drawIcon("trade-steel-fixer", [
  ["path", { d: "M3 8h18M3 16h18" }],
  ["path", { d: "M8 3v18M16 3v18" }],
  ["path", { d: "M6.5 9.5l3-3M14.5 17.5l3-3" }],
]);

/** Painter and blaster: a spray gun with its cup and spray. */
export const TradePainterBlasterIcon = drawIcon("trade-painter-blaster", [
  ["path", { d: "M8 7h9a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2H8z" }],
  ["path", { d: "M8 9.5H6" }],
  ["path", { d: "M15 12l1 8h3l-1-8" }],
  ["path", { d: "M12 12v3" }],
  ["path", { d: "M11 7V4.5h4V7" }],
  ["path", { d: "M3 7h.01M2.5 9.5h.01M3 12h.01" }],
]);

/** HVAC technician: a wall air conditioner blowing air. */
export const TradeHvacTechnicianIcon = drawIcon("trade-hvac-technician", [
  ["rect", { x: 2, y: 4, width: 20, height: 9, rx: 2 }],
  ["path", { d: "M6 10h12" }],
  ["path", { d: "M18 7h.01" }],
  ["path", { d: "M7 16c1 1 1 2 0 3M12 16c1 1 1 2 0 3M17 16c1 1 1 2 0 3" }],
]);

/** Heavy equipment operator: an excavator on tracks. */
export const TradeHeavyEquipmentOperatorIcon = drawIcon("trade-heavy-equipment-operator", [
  ["rect", { x: 2, y: 17, width: 13, height: 4, rx: 2 }],
  ["path", { d: "M4 17v-5h4l1-4h4v9" }],
  ["path", { d: "M13 11l4-7 3 5" }],
  ["path", { d: "M20 9v4.5a1.5 1.5 0 0 1-1.5 1.5H17" }],
]);

/** QA/QC inspector: a magnifier with a tick. */
export const TradeQaQcInspectorIcon = drawIcon("trade-qa-qc-inspector", [
  ["circle", { cx: 10, cy: 10, r: 6.5 }],
  ["path", { d: "M14.8 14.8 20.5 20.5" }],
  ["path", { d: "M7.5 10l2 2 3.5-4" }],
]);

/** NDT technician: a flaw detector screen showing ultrasonic echoes. */
export const TradeNdtTechnicianIcon = drawIcon("trade-ndt-technician", [
  ["rect", { x: 2, y: 4, width: 20, height: 13, rx: 2 }],
  ["path", { d: "M5 13h3l1.5-6 1.5 6h3l1-3 1 3h2" }],
  ["path", { d: "M9 21h6M12 17v4" }],
]);

/** Any other trade: a toolbox. */
export const TradeGenericIcon = drawIcon("trade-generic", [
  ["rect", { x: 2, y: 8, width: 20, height: 12, rx: 2 }],
  ["path", { d: "M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }],
  ["path", { d: "M2 13h20" }],
  ["path", { d: "M10 13v2h4v-2" }],
]);
