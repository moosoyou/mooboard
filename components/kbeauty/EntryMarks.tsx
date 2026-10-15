import { Fragment, type ReactNode } from "react";
import { MARK_SPLIT } from "@/lib/kbeauty/tradeNotes";

/**
 * A lettered single-month entry where a figure holds it — the long run's a and
 * b (tradeNotes.TRADE_NOTES), the Monthly view's c (RESIDUAL_ENTRIES). Shown
 * as published: the letter is a pointer to the entry's words, listed once per
 * view, never a caution — so it is set in neutral ink, the long run's lane
 * letters' own, never amber.
 */

type Worded = { letter: string; text: string | null };

/** The words behind a set of letters, for a mark's tooltip. */
function titleOf(letters: readonly string[], entries: readonly Worded[] | undefined): string | undefined {
  const words = letters.flatMap((l) => {
    const t = entries?.find((e) => e.letter === l)?.text;
    return t ? [`${l}: ${t}`] : [];
  });
  return words.length ? words.join("\n") : undefined;
}

/**
 * The letters beside a figure, as a superscript; nothing when there are none.
 * A screen reader hears what the letter is ("single-month entry c"), not a
 * bare "c" run into the figure.
 */
export function Mark({ letters, entries }: { letters: readonly string[] | null | undefined; entries?: readonly Worded[] }) {
  if (!letters?.length) return null;
  return (
    <sup className="ml-px font-semibold text-text-dim" title={titleOf(letters, entries)}>
      <span aria-hidden>{letters.join(",")}</span>
      <span className="sr-only">{` (single-month entr${letters.length === 1 ? "y" : "ies"} ${letters.join(", ")})`}</span>
    </sup>
  );
}

/**
 * A sentence with markText's "[c]" marks drawn as superscripts. `plain`, when
 * given, draws the words between the marks (a term linked to the Reference,
 * say: ReferenceLinks.TurnoverTerm).
 */
export function Marked({ text, entries, plain }: { text: string; entries?: readonly Worded[]; plain?: (words: string) => ReactNode }) {
  const parts = text.split(new RegExp(MARK_SPLIT.source, "g"));
  const words = (p: string, key: number) => (plain ? <Fragment key={key}>{plain(p)}</Fragment> : p);
  if (parts.length === 1) return <>{words(text, 0)}</>;
  return (
    <>
      {parts.map((p, i) => (i % 2 ? <Mark key={i} letters={p.split(",")} entries={entries} /> : words(p, i)))}
    </>
  );
}

/** A sentence's text as a tooltip or an accessible name reads it: "+43.3% (c)". */
export function plainMarks(text: string): string {
  return text.replace(new RegExp(MARK_SPLIT.source, "g"), " ($1)");
}

/**
 * The entries a view letters, listed once, each saying what its letter is:
 * "c Single-month entry. Aug 2026: … Shown as published." — every word in the
 * dim ink, above 4.5:1 on the panel in both themes (the faint ink is under it).
 */
export function EntryList({ entries, className = "" }: { entries: readonly Worded[]; className?: string }) {
  const shown = entries.filter((e) => e.text);
  if (!shown.length) return null;
  return (
    <ul className={`max-w-[120ch] space-y-0.5 text-label text-text-dim ${className}`}>
      {shown.map((e) => (
        <li key={e.letter}>
          <b className="num mr-1 font-semibold text-text">{e.letter}</b>
          Single-month entry. {e.text} Shown as published.
        </li>
      ))}
    </ul>
  );
}
