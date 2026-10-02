"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { movementOf } from "@/lib/kbeauty/trade";
import { formatPct } from "@/lib/kbeauty/tradeFormat";
import { WHY_TEXT, type Delta } from "@/lib/kbeauty/tradeView";
import { movementText } from "@/lib/kbeauty/signal";
import type { SeriesKey } from "@/lib/kbeauty/tradeRegions";

/**
 * Small pieces the Exports tab's panels share: a measured width for the
 * charts, a signed change with its reason when withheld, a toggle group, a
 * section header, and the caution hatch as an SVG pattern.
 */

/**
 * The element's content width in CSS pixels, tracked with a ResizeObserver.
 *
 * WHY THE CHARTS MEASURE instead of scaling a fixed viewBox like the shelf
 * strips do: those strips are ~220px drawn at about their own size, so their
 * 9px labels stay 9px. A 720-unit export chart squeezed onto a 343px phone
 * would shrink every axis label to under 5px. Drawing at the real width keeps
 * text at its size and gives the bars the space there is. Null until measured,
 * and the caller reserves the height meanwhile, so nothing jumps.
 */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number | null] {
  const ref = useRef<T>(null);
  const [w, setW] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(Math.floor(el.getBoundingClientRect().width));
    const ro = new ResizeObserver((entries) => {
      const next = Math.floor(entries[0]?.contentRect.width ?? 0);
      setW((prev) => (prev === next ? prev : next));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/**
 * A signed change in the movement colours — or, when withheld, the reason in
 * words: "small base" (neutral: the base is simply small), "not comparable"
 * (caution: the definition changed under it), "unread" (caution: a member of
 * one of the two windows was not read — the board's rule is that a read gap
 * is amber, never a faint dash that reads as "nothing to say") or a dash. The
 * full reason is the tooltip.
 */
export function DeltaText({ d, label, className = "" }: { d: Delta; label?: string; className?: string }) {
  const lead = label ? <span className="text-text-faint">{label} </span> : null;
  if (d.pct == null) {
    const title = d.why ? WHY_TEXT[d.why] : undefined;
    return (
      <span className={`${className} text-text-faint`} title={title}>
        {lead}
        {d.why === "small_base" ? (
          "small base"
        ) : d.why === "break" ? (
          <span className="text-caution">not comparable</span>
        ) : d.why === "unread" ? (
          <span className="text-caution">unread</span>
        ) : (
          "—"
        )}
      </span>
    );
  }
  return (
    <span className={`${className} ${movementText(movementOf(d.pct))}`}>
      {lead}
      {formatPct(d.pct)}
    </span>
  );
}

export interface ToggleOption<T extends string> {
  key: T;
  label: string;
  title?: string;
}

/** A segmented control. The selected option is interface state, so it wears the app accent, never a signal hue. */
export function Toggle<T extends string>({ label, options, value, onChange }: { label: string; options: ToggleOption<T>[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={label}>
      <span className="mr-1 text-micro uppercase tracking-wider text-text-faint">{label}</span>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          onClick={() => onChange(o.key)}
          aria-pressed={o.key === value}
          title={o.title}
          className={`rounded border px-2 py-0.5 text-label uppercase tracking-wider ${
            o.key === value ? "border-accent-2/50 bg-panel-2 text-text" : "border-border text-text-faint hover:text-text-dim"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SectionHeader({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h3 className="text-data font-semibold uppercase tracking-wider text-text-dim">{title}</h3>
      {children && <p className="max-w-[110ch] text-label text-text-faint">{children}</p>}
    </header>
  );
}

/** The caution hatch as an SVG pattern, for a period not read in full. */
export function HatchPattern({ id }: { id: string }) {
  return (
    <defs>
      <pattern id={id} width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="1" height="4" className="fill-caution-mark/60" />
      </pattern>
    </defs>
  );
}

/** A legend swatch: a short line, a bar or the hatch. */
export function Swatch({ kind, className = "", style }: { kind: "bar" | "line" | "box"; className?: string; style?: React.CSSProperties }) {
  const shape = kind === "line" ? "h-0.5 w-3.5" : kind === "bar" ? "h-2.5 w-1.5 rounded-t-sm" : "size-2.5 border border-border";
  return <i aria-hidden className={`mr-1 inline-block align-middle ${shape} ${className}`} style={style} />;
}

/** A headline figure: label, one big value (proportional digits — it stands
 *  alone, it is not a column), and the lines that qualify it. */
export function Tile({ label, value, children }: { label: React.ReactNode; value: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-panel px-3 py-2">
      <span className="block text-micro uppercase tracking-wider text-text-faint">{label}</span>
      <span className="block text-2xl font-semibold leading-tight text-text">{value}</span>
      {children && <div className="mt-0.5 space-y-0.5 text-micro leading-snug text-text-faint">{children}</div>}
    </div>
  );
}

/** Short destination names for narrow label columns; the full name is always the tooltip. */
export const SHORT_DEST: Record<SeriesKey, string> = {
  WORLD: "World",
  US: "US",
  CN: "China",
  JP: "Japan",
  HK: "Hong Kong",
  TW: "Taiwan",
  ASEAN: "ASEAN-10",
  EU27: "EU-27",
  UK: "UK",
  ME: "Middle East",
  RUCA: "Russia & CA",
  ROW: "Rest of world",
};
