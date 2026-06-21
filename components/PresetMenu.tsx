"use client";

import { useEffect, useRef, useState } from "react";
import { PRESETS, type Preset } from "@/lib/presets";

export function PresetMenu({
  onLoad,
  onClear,
  presets = PRESETS,
}: {
  onLoad: (preset: Preset) => void;
  onClear: () => void;
  presets?: Preset[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="rounded border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-text-faint hover:border-border-strong hover:text-text-dim"
        title="Add a preset group"
      >
        + Group
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-1 max-h-80 w-48 overflow-y-auto rounded border border-border-strong bg-panel shadow-2xl">
          {presets.map((p) => (
            <button
              key={p.id}
              onClick={() => {
                onLoad(p);
                setOpen(false);
              }}
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-panel-2"
            >
              <span className="text-xs font-medium text-text">{p.label}</span>
              <span className="num text-[10px] text-text-faint">
                {p.symbols.length}
              </span>
            </button>
          ))}
          <button
            onClick={() => {
              onClear();
              setOpen(false);
            }}
            className="w-full border-t border-border px-3 py-2 text-left text-xs text-text-faint hover:bg-panel-2 hover:text-down"
          >
            Clear watchlist
          </button>
        </div>
      )}
    </div>
  );
}
