"use client";

import * as React from "react";
import { MoveHorizontal } from "lucide-react";
import { cn, resolveImageUrl } from "@/lib/utils";

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  beforeLabel?: string;
  afterLabel?: string;
  alt?: string;
  initialPosition?: number;
  className?: string;
}

/**
 * Accessible, keyboard- and pointer-friendly before/after image comparison slider.
 * Supports drag/click anywhere on the canvas plus ArrowLeft/Right, Shift+Arrow, Home/End, PageUp/PageDown.
 */
export function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
  beforeLabel = "Original",
  afterLabel = "Enhanced",
  alt = "Product image comparison",
  initialPosition = 50,
  className,
}: BeforeAfterSliderProps) {
  const [position, setPosition] = React.useState(initialPosition);
  const [isDragging, setIsDragging] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  const resolvedBefore = resolveImageUrl(beforeUrl) ?? "";
  const resolvedAfter = resolveImageUrl(afterUrl) ?? "";

  const updateFromClientX = React.useCallback((clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const next = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.max(0, Math.min(100, Math.round(next * 10) / 10)));
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setIsDragging(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2;
    let next: number | null = null;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      next = position - step;
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      next = position + step;
    } else if (e.key === "PageDown") {
      next = position - 15;
    } else if (e.key === "PageUp") {
      next = position + 15;
    } else if (e.key === "Home") {
      next = 0;
    } else if (e.key === "End") {
      next = 100;
    }
    if (next !== null) {
      e.preventDefault();
      setPosition(Math.max(0, Math.min(100, Math.round(next))));
    }
  };

  const rounded = Math.round(position);

  return (
    <div className={cn("space-y-2", className)}>
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative aspect-[4/3] w-full select-none overflow-hidden rounded-xl border border-border bg-muted touch-none cursor-ew-resize"
      >
        {/* After (base layer) */}
        <img
          src={resolvedAfter}
          alt={`${alt} (${afterLabel})`}
          draggable={false}
          className="h-full w-full object-contain bg-muted/60"
        />

        {/* Before (clipped overlay) */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
          aria-hidden="true"
        >
          <img
            src={resolvedBefore}
            alt=""
            draggable={false}
            className="h-full w-full object-contain bg-muted/60"
          />
        </div>

        {/* Corner labels */}
        <span className="pointer-events-none absolute left-3 top-3 rounded-md bg-slate-950/75 px-2 py-1 text-xs font-medium text-white backdrop-blur-xs">
          {beforeLabel}
        </span>
        <span className="pointer-events-none absolute right-3 top-3 rounded-md bg-teal-700/90 px-2 py-1 text-xs font-medium text-white backdrop-blur-xs">
          {afterLabel}
        </span>

        {/* Divider line & keyboard-accessible slider handle */}
        <div
          className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-white shadow-[0_0_8px_rgba(15,23,42,0.5)]"
          style={{ left: `${position}%` }}
          aria-hidden="true"
        />
        <div
          role="slider"
          tabIndex={0}
          aria-label={`Compare ${beforeLabel} and ${afterLabel} images`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={rounded}
          aria-valuetext={`${rounded}% ${beforeLabel}, ${100 - rounded}% ${afterLabel}`}
          onKeyDown={handleKeyDown}
          style={{ left: `${position}%` }}
          className="absolute top-1/2 z-20 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-white shadow-md transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-95"
        >
          <MoveHorizontal className="h-4 w-4" aria-hidden="true" />
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>Drag handle or use arrow keys to compare</span>
        <span className="tabular-nums font-medium text-foreground">
          {rounded}% / {100 - rounded}%
        </span>
      </div>
    </div>
  );
}
