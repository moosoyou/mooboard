import type { PersistenceClass } from "@/lib/kbeauty/persistence";

/**
 * A listing's (or a brand's) class in Shelf · Track record, as one neutral
 * glyph: filled for a stayer, half for a regular, hollow for an occasional.
 * Inline SVG in `currentColor` (the dim text shade), never a unicode circle,
 * so it draws the same in every font, and never a hue: the classes are a
 * reading of reads, not a signal (the board's colour language). The legend
 * and every row draw this one component.
 */
export function ClassGlyph({ cls, label, className = "" }: { cls: PersistenceClass; label: string; className?: string }) {
  return (
    <svg viewBox="0 0 10 10" width={10} height={10} role="img" aria-label={label} className={`inline-block shrink-0 align-[-1px] text-text-dim ${className}`}>
      <title>{label}</title>
      <circle cx={5} cy={5} r={4} fill={cls === "STAYER" ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.2} />
      {cls === "REGULAR" && <path d="M5 1 A4 4 0 0 0 5 9 Z" fill="currentColor" />}
    </svg>
  );
}
