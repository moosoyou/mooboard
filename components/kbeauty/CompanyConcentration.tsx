"use client";

import { useMemo } from "react";
import type { CompanyEntry } from "@/lib/kbeauty/companyFold";
import { concentrationRows, type ConcentrationLine } from "@/lib/kbeauty/companiesView";
import { CONCENTRATION_LIMIT } from "@/lib/kbeauty/signalsText";
import { AboutLink } from "./ReferenceLinks";
import { ShareBar } from "./SignalBits";

/**
 * Concentration as filed (Release 2, R2.5) — the largest customer (or the top
 * three or five, or the filing's statement that none reaches 10%) and the
 * largest disclosed region line, each for one period pair, with a neutral
 * 0–100% bar and a tick for the prior period.
 *
 * NEUTRAL BY RULE (lib/kbeauty/companiesView.ts): a high share is not a data
 * caution, so never amber, and not a movement, so never green or red. No
 * table column, no Overview presence, no sort across companies. A line with
 * nothing recorded (no customer figure, no regional split) is left out —
 * never a 0%; the 10% rule is stated once, in the Limit.
 */
export function CompanyConcentration({ e }: { e: CompanyEntry }) {
  const rows = useMemo(() => concentrationRows(e.record, e.fold), [e]);
  return (
    <div className="space-y-2">
      {rows.customers && <Line l={rows.customers} what="Customers" />}
      {rows.region && <Line l={rows.region} what="Revenue lines" />}
      <p className="max-w-[110ch] text-label leading-snug text-text-faint">
        <span className="font-semibold text-text-dim">Limit.</span> {CONCENTRATION_LIMIT} <AboutLink entry="signals" />
      </p>
    </div>
  );
}

function Line({ l, what }: { l: ConcentrationLine; what: string }) {
  const title = [l.title, ...l.derived.map((d) => `Derived: ${d}`)].filter(Boolean).join("\n");
  const pct = (x: number | null) => (x == null ? null : `${Math.round(x * 1000) / 10}%`);
  const label = l.bar != null ? `${what}: ${pct(l.bar)} of ${l.barOf ?? "revenue"}${l.tick != null ? `; prior period ${pct(l.tick)}` : ""}` : what;
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-x-3">
      {/* The bar leads the line, so it sits beside its own number at every width. */}
      {l.bar != null ? <ShareBar share={l.bar} prior={l.tick} label={label} className="w-full self-center" /> : <span />}
      <p className={`max-w-[100ch] text-label leading-snug ${l.faint ? "text-text-faint" : "text-text"}`} title={title || undefined}>
        {l.text}
        {/* The arithmetic behind a derived % is the tooltip; a screen reader gets it inline. */}
        {l.derived.length > 0 && <span className="sr-only"> Arithmetic: {l.derived.join("; ")}</span>}
      </p>
    </div>
  );
}
