"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { movementOf, type MomBandRead } from "@/lib/kbeauty/trade";
import { formatPct } from "@/lib/kbeauty/tradeFormat";
import type { Delta } from "@/lib/kbeauty/tradeView";
import { movementText } from "@/lib/kbeauty/signal";
import type { SeriesKey } from "@/lib/kbeauty/tradeRegions";
import { shortMonth, type Period } from "@/lib/kbeauty/tradePeriods";
import { Mark } from "./EntryMarks";

/**
 * Small pieces the Exports tab's panels share: a measured width for the
 * charts, a signed change, a MoM's seasonal band, a toggle group and a
 * section header.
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
 * A signed change in the movement colours, with its label ("YoY +12.3%") — or
 * nothing at all. A change the fold does not show (a small base, a definition
 * change, a month not read) is not a fact to annotate on the face: the label
 * goes with it, so the caller never prints "YoY —". The rules for when a
 * change is left out are stated once, in the Reference.
 */
export function DeltaText({ d, label, className = "" }: { d: Delta; label?: string; className?: string }) {
  if (d.pct == null) return null;
  return (
    <span className={`${className} ${movementText(movementOf(d.pct))}`}>
      {label ? <span className="text-text-faint">{label} </span> : null}
      {formatPct(d.pct)}
    </span>
  );
}

/**
 * A calendar-shift note with the figure it points to folded in, once both
 * months of the festival's pair are out: "… read the Jan–Feb combined YoY:
 * +18.2%." — one clause, never the note and then the figure again. The note
 * alone until then.
 */
export function ShiftNote({ note, pair }: { note: string; pair?: Delta | null }) {
  if (pair?.pct == null) return <>{note}</>;
  return (
    <>
      {note.replace(/\.$/, "")}: <DeltaText d={pair} />.
    </>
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

/** A legend swatch: a short line, a bar or a box. */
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

const pctSigned = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(1)}%`;

/**
 * The band a raw MoM is shown against (trade.ts momBand): " · Aug’s MoM over
 * the prior 5 years: −12.0% to +8.7%" — after a tile's MoM, on every series
 * whose headline has one, so no MoM stands without it where it can be read.
 */
/** `marks`: each end's letters, by the month it is the MoM of (tradeView.headlineMarks bandMin / bandMax). */
export function MomBand({ band, period, marks, entries }: { band: MomBandRead | null; period: Period; marks?: { min: string[]; max: string[] }; entries?: readonly { letter: string; text: string | null }[] }) {
  if (!band) return null;
  return (
    <span className="num">
      {" "}
      · {shortMonth(period)}’s MoM over the prior {band.n} years: {pctSigned(band.min)}
      <Mark letters={marks?.min} entries={entries} /> to {pctSigned(band.max)}
      <Mark letters={marks?.max} entries={entries} />
    </span>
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
  AU: "Australia",
  ME: "Middle East",
  RUCA: "Russia & C. Asia",
  ROW: "Rest of world",
};
