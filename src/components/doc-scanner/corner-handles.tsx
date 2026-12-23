"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { formatLabel } from "@/components/messages/labels";
import { clampPoint, type Point, type Quad } from "@/modules/doc-scanner/warp";

const CORNER_KEYS = ["corner.tl", "corner.tr", "corner.br", "corner.bl"] as const;

export type CornerLabels = Record<(typeof CORNER_KEYS)[number] | "corner.position", string>;

/**
 * The four corner handles over the photo. Drag them with a finger or the mouse, or select one (Tab) and move it with
 * the arrow keys: 1% a press, 5% with Shift. Coordinates are fractions (0..1) of the photo.
 */
export function CornerHandles({
  width,
  height,
  corners,
  labels,
  describedBy,
  onChange,
}: {
  /** The photo's drawn size in pixels (the overlay uses the same shape, so the handles stay round). */
  width: number;
  height: number;
  corners: Quad;
  labels: CornerLabels;
  describedBy: string;
  onChange: (index: number, point: Point) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const radius = Math.max(width, height) * 0.03;
  const points = corners.map((p) => `${p.x * width},${p.y * height}`).join(" ");

  const fromPointer = (event: PointerEvent<SVGGElement>): Point | null => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return null;
    return clampPoint({ x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height });
  };

  const onKeyDown = (index: number, event: KeyboardEvent<SVGGElement>) => {
    const step = event.shiftKey ? 0.05 : 0.01;
    const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const delta = move[event.key];
    if (!delta) return;
    event.preventDefault();
    const current = corners[index]!;
    onChange(index, clampPoint({ x: current.x + delta[0], y: current.y + delta[1] }));
  };

  return (
    <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 size-full touch-none overflow-visible select-none" data-testid="scanner-corners">
      <polygon points={points} className="fill-teal/15 stroke-teal" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      {corners.map((p, index) => {
        const name = labels[CORNER_KEYS[index]!];
        return (
          <g
            key={CORNER_KEYS[index]}
            role="button"
            tabIndex={0}
            aria-label={formatLabel(labels["corner.position"], { corner: name, x: Math.round(p.x * 100), y: Math.round(p.y * 100) })}
            aria-describedby={describedBy}
            className="group cursor-grab outline-none active:cursor-grabbing"
            onKeyDown={(event) => onKeyDown(index, event)}
            onPointerDown={(event) => {
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              event.currentTarget.focus();
              setDragging(index);
            }}
            onPointerMove={(event) => {
              if (dragging !== index) return;
              const point = fromPointer(event);
              if (point) onChange(index, point);
            }}
            onPointerUp={() => setDragging(null)}
            onPointerCancel={() => setDragging(null)}
          >
            {/* A larger see-through circle makes the handle easy to catch with a finger. */}
            <circle cx={p.x * width} cy={p.y * height} r={radius * 2} className="fill-transparent" />
            <circle cx={p.x * width} cy={p.y * height} r={radius * 1.45} className="fill-none stroke-navy opacity-0 group-focus-visible:opacity-100" strokeWidth={3} vectorEffect="non-scaling-stroke" />
            <circle cx={p.x * width} cy={p.y * height} r={radius} className="fill-white/80 stroke-teal-strong" strokeWidth={3} vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
    </svg>
  );
}
