"use client";

import { useEffect, useRef, useState } from "react";
import type { Watchlist } from "@/lib/useWatchlists";

export function WatchlistSelector({
  lists,
  activeId,
  onSwitch,
  onCreate,
  onRename,
  onDelete,
}: {
  lists: Watchlist[];
  activeId: string;
  onSwitch: (id: string) => void;
  onCreate: (name?: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const active = lists.find((l) => l.id === activeId) ?? lists[0];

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
        className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-text hover:text-accent"
        title="Switch watchlist"
      >
        {active?.name ?? "Watchlist"} ▾
      </button>
      {open && (
        <div className="absolute left-0 z-50 mt-1 w-52 overflow-hidden rounded border border-border-strong bg-panel shadow-2xl">
          {lists.map((l) => (
            <div
              key={l.id}
              className={`group flex items-center gap-1 px-2 py-1.5 text-xs hover:bg-panel-2 ${
                l.id === activeId ? "bg-panel-2" : ""
              }`}
            >
              <button
                onClick={() => {
                  onSwitch(l.id);
                  setOpen(false);
                }}
                className="flex flex-1 items-center gap-2 text-left"
              >
                <span className={l.id === activeId ? "text-accent" : "text-text"}>
                  {l.name}
                </span>
                <span className="num text-[10px] text-text-faint">{l.symbols.length}</span>
              </button>
              <button
                onClick={() => {
                  const name = window.prompt("Rename watchlist", l.name);
                  if (name != null) onRename(l.id, name);
                }}
                className="px-1 text-text-faint opacity-0 hover:text-text group-hover:opacity-100"
                title="Rename"
              >
                ✎
              </button>
              <button
                onClick={() => onDelete(l.id)}
                className="px-1 text-text-faint opacity-0 hover:text-down group-hover:opacity-100"
                title="Delete"
              >
                ✕
              </button>
            </div>
          ))}
          <button
            onClick={() => {
              const name = window.prompt("New watchlist name", "");
              onCreate(name ?? undefined);
              setOpen(false);
            }}
            className="w-full border-t border-border px-3 py-2 text-left text-xs text-accent hover:bg-panel-2"
          >
            ＋ New list
          </button>
        </div>
      )}
    </div>
  );
}
