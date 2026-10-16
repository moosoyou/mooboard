"use client";

import { useMemo } from "react";
import { lastShown, type BasisCube, type DestinationInfo } from "@/lib/kbeauty/trade";
import { MIX_LEAN, mixSubTone, mixTable, mixTint, type MixCell } from "@/lib/kbeauty/tradeMix";
import { monthLabel, type Period } from "@/lib/kbeauty/tradePeriods";
import { entriesOn, markText, windowLetters, type EntryMark } from "@/lib/kbeauty/tradeNotes";
import type { SeriesKey } from "@/lib/kbeauty/tradeRegions";
import { SectionHeader } from "./ExportsBits";
import { Mark, plainMarks } from "./EntryMarks";

/**
 * What each market buys: destination × category as an index of the world's
 * mix (lib/kbeauty/tradeMix.ts). 1.0× is the world's proportion; the cell
 * darkens the further a market leans INTO a category, and stays clear where
 * it leans away — one neutral ramp, because green and red mean movement on
 * this board, not more and less. Bold at ≥ 1.5× or ≤ 1/1.5. Under each index,
 * the category's share of the market and the arrow of its lean against a year
 * earlier. One sentence above names the strongest leans of the markets over
 * $100mn a year.
 *
 * A lettered entry (`entries`, tradeNotes) moves every index whose 12 months
 * hold it, through World's mix: one line under the header says so, once,
 * instead of a letter in every cell; only a row whose own series holds it
 * (World mix, Rest of world) is lettered, after its name — World mix only on
 * its own 12 months, since it has no arrow — and in each of its cells'
 * tooltips, after the name as on a bar's ("Rest of world (c) · Skincare").
 */
export function ExportsMix({ cube, periods, destinations, entries = [] }: { cube: BasisCube; periods: Period[]; destinations: DestinationInfo[]; entries?: readonly EntryMark[] }) {
  const end = lastShown(cube.series.WORLD.total!);
  const t = useMemo(() => mixTable(cube, destinations, end), [cube, destinations, end]);
  if (!t || t.rows.every((r) => r.cells.every((c) => c.index == null))) return null;
  const label = (k: string) => cube.buckets.find((b) => b.key === k)?.label ?? k;
  const top = t.leans.slice(0, 4);
  // A row's letters: the entries its 12 months, or the 12 a year earlier its arrow reads, hold on its own total.
  const lettersOf = (key: SeriesKey) => windowLetters(entriesOn(entries, cube.key, "total", key), periods[end], 12, 12);
  // Every index reads World's mix over both windows; the World mix row itself shows only the 12 months to `end`.
  const inWorld = entries.filter((e) => lettersOf("WORLD").includes(e.letter));
  const worldLetters = windowLetters(entriesOn(entries, cube.key, "total", "WORLD"), periods[end], 12);

  return (
    <section className="border-b border-border px-4 pb-4 pt-4">
      <SectionHeader title={`What each market buys · ${cube.label}`}>
        Each category’s share of a destination against its share of World, 12 months to {monthLabel(periods[end])}. 1.0× is the world’s mix; the arrow is the lean against a year earlier.
      </SectionHeader>
      {inWorld.map((e) => (
        <p key={e.id} className="-mt-2 mb-3 max-w-[120ch] text-label text-text-faint">
          Every index over 12 months that include {monthLabel(e.period)} is against a World mix that holds <b className="font-semibold text-text-dim">{e.letter}</b>, listed at the top of the tab.
        </p>
      ))}
      {top.length > 0 && (
        <p className="mb-2 max-w-[120ch] text-data text-text">
          Strongest leans, against the world’s mix:{" "}
          {[...new Set(top.map((l) => l.key))].map((k, i) => (
            <span key={k}>
              {i ? "; " : ""}
              <span className="font-semibold">{top.find((l) => l.key === k)!.label}</span>{" "}
              {top
                .filter((l) => l.key === k)
                .map((l) => `${label(l.bucket)} ${l.index.toFixed(1)}×`)
                .join(", ")}
            </span>
          ))}
          .
        </p>
      )}
      <div className="max-w-[1100px] overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[680px] border-collapse text-data">
          <thead>
            <tr className="border-b border-border-strong text-left align-bottom text-micro uppercase tracking-wider text-text-faint">
              <th scope="col" className="sticky left-0 z-[1] bg-panel px-2 py-1.5 font-semibold">
                Destination
              </th>
              {cube.buckets.map((b) => (
                <th key={b.key} scope="col" title={b.tooltip} className="cursor-help px-2 py-1.5 text-right font-semibold">
                  {b.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-border-strong">
              <th scope="row" className="sticky left-0 z-[1] bg-panel px-2 py-1 text-left font-semibold text-text">
                World mix
                <Mark letters={worldLetters} entries={entries} />
              </th>
              {t.world.map((c) => (
                <td key={c.bucket} className="num px-2 py-1 text-right text-text-dim">
                  {c.share != null ? `${(c.share * 100).toFixed(1)}%` : null}
                </td>
              ))}
            </tr>
            {t.rows.map((r) => (
              <tr key={r.key} className={r.key === "ROW" ? "border-t border-border-strong" : "border-b border-border"}>
                <th scope="row" className="sticky left-0 z-[1] bg-panel px-2 py-1 text-left font-medium text-text-dim">
                  <span className="whitespace-nowrap">
                    {r.label}
                    <Mark letters={lettersOf(r.key)} entries={entries} />
                  </span>
                </th>
                {r.cells.map((c) => (
                  <Cell key={c.bucket} c={c} title={`${r.label}${plainMarks(markText(lettersOf(r.key)))} · ${label(c.bucket)}`} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-micro text-text-faint">
        A stronger tint = leans further into the category; clear = at or below the world’s mix. <b className="font-bold text-text-dim">bold</b> = {MIX_LEAN.toFixed(1)}× or more, or {(1 / MIX_LEAN).toFixed(2)}× or less. ↑ ↓ = the lean moved by a tenth or more against the 12
        months to a year earlier. A lean says what a market favours, not how much it takes. Exports are where goods were declared to; a hub’s mix is its onward trade’s.
      </p>
    </section>
  );
}

function Cell({ c, title }: { c: MixCell; title: string }) {
  if (c.index == null) return <td className="bg-panel" />;
  // One neutral ramp: opacity grows with log2 of the lean above 1, capped at 3×.
  const a = mixTint(c.index);
  const strong = c.index >= MIX_LEAN || c.index <= 1 / MIX_LEAN;
  const d = c.priorIndex != null ? c.index - c.priorIndex : null;
  const arrow = d != null && Math.abs(d) >= 0.1 ? (d > 0 ? "↑" : "↓") : "";
  const tip = `${title}\n${c.index.toFixed(2)}× the world's share${c.share != null ? ` · ${(c.share * 100).toFixed(1)}% of this market` : ""}${c.priorIndex != null ? `\nA year earlier: ${c.priorIndex.toFixed(2)}×` : ""}`;
  // The share and the arrow sit on the cell's own tint: a shade that clears 4.5:1 on it (tradeMix.mixSubTone).
  const sub = mixSubTone(a);
  return (
    <td title={tip} className="relative px-2 py-1 text-right align-middle">
      <span aria-hidden className="absolute inset-0 bg-text" style={{ opacity: a }} />
      <span className={`num relative block ${strong ? "font-bold text-text" : "text-text-dim"}`}>
        {c.index.toFixed(2)}×{arrow && <span className={`ml-0.5 font-normal ${sub}`}>{arrow}</span>}
      </span>
      {c.share != null && <span className={`num relative block text-micro ${sub}`}>{(c.share * 100).toFixed(0)}%</span>}
    </td>
  );
}

