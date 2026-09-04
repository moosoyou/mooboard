"use client";

import { PRESETS } from "@/lib/presets";
import { PresetMenu } from "@/components/PresetMenu";
import { SymbolSearch } from "@/components/SymbolSearch";
import { ClearUniverseButton } from "./ClearUniverseButton";

/**
 * Set the Biopharma universe from the Universe tab itself.
 *
 * The Biopharma watchlist is its own namespaced list — it was never the Equity
 * watchlist — but its only editor lived inside the Catalyst tab, so from this
 * tab the scope badge read "Global" with no way to change it. Same list, same
 * storage key, second door: Catalyst and Pipeline follow whatever is set here,
 * and the change feed below can be scoped to it.
 *
 * Stays in the browser like every other watchlist. Nothing here is sent
 * anywhere except the ticker symbols that any quote lookup already sends.
 */
const BIO_PRESETS = PRESETS.filter((p) => p.class === "biopharma");

export interface UniverseWatchlist {
  symbols: string[];
  add: (symbol: string) => void;
  remove: (symbol: string) => void;
  loadPreset: (name: string, symbols: string[]) => void;
  clear: () => void;
}

export function UniverseEditor({ watchlist }: { watchlist: UniverseWatchlist }) {
  const n = watchlist.symbols.length;
  return (
    <section className="mx-2 mb-2 rounded-lg border border-border bg-panel-2/40 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex items-baseline gap-2">
          <h3 className="text-label font-semibold uppercase tracking-wider text-text-dim">Your universe</h3>
          <span className="num text-label text-text-faint">
            {n === 0 ? "empty — featured large-caps apply" : `${n} name${n === 1 ? "" : "s"}`}
          </span>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <PresetMenu
            presets={BIO_PRESETS}
            onLoad={(p) => watchlist.loadPreset(p.label, p.symbols)}
            onClear={watchlist.clear}
          />
          <div className="w-52">
            <SymbolSearch assetClass="equity" onSelect={(sym) => watchlist.add(sym)} />
          </div>
        </div>
      </div>

      {n > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {watchlist.symbols.map((s) => (
            <span
              key={s}
              className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-data font-medium text-text-dim"
            >
              <span className="num">{s}</span>
              <button
                type="button"
                onClick={() => watchlist.remove(s)}
                title={`Remove ${s}`}
                aria-label={`Remove ${s} from biopharma universe`}
                className="text-text-faint hover:text-down"
              >
                ✕
              </button>
            </span>
          ))}
          <ClearUniverseButton count={n} onClear={watchlist.clear} className="ml-1" />
        </div>
      )}

      <p className="mt-1.5 text-label leading-snug text-text-faint">
        Catalyst and Pipeline follow this list. The change feed below covers the whole banked universe
        by default — switch it to <span className="text-text-dim">Mine</span> to see only your names.
        Stored in this browser only.
      </p>
    </section>
  );
}
