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
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const active = lists.find((l) => l.id === activeId) ?? lists[0];

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setEditingId(null);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  function startEdit(l: Watchlist) {
    setEditingId(l.id);
    setDraft(l.name);
  }
  function commitEdit() {
    if (editingId) onRename(editingId, draft);
    setEditingId(null);
  }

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
        <div className="absolute left-0 z-50 mt-1 w-56 overflow-hidden rounded border border-border-strong bg-panel shadow-2xl">
          {lists.map((l) => (
            <div
              key={l.id}
              className={`group flex items-center gap-1 px-2 py-1.5 text-xs hover:bg-panel-2 ${
                l.id === activeId ? "bg-panel-2" : ""
              }`}
            >
              {editingId === l.id ? (
                <input
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitEdit();
                    if (e.key === "Escape") setEditingId(null);
                  }}
                  onBlur={commitEdit}
                  className="num flex-1 rounded border border-border-strong bg-panel-2 px-1.5 py-0.5 text-xs text-text outline-none"
                />
              ) : (
                <>
                  <button
                    onClick={() => {
                      onSwitch(l.id);
                      setOpen(false);
                    }}
                    onDoubleClick={() => startEdit(l)}
                    className="flex flex-1 items-center gap-2 text-left"
                  >
                    <span className={l.id === activeId ? "text-accent" : "text-text"}>
                      {l.name}
                    </span>
                    <span className="num text-[10px] text-text-faint">
                      {l.symbols.length}
                    </span>
                  </button>
                  <button
                    onClick={() => startEdit(l)}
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
                </>
              )}
            </div>
          ))}
          <button
            onClick={() => onCreate()}
            className="w-full border-t border-border px-3 py-2 text-left text-xs text-accent hover:bg-panel-2"
          >
            ＋ New list
          </button>
        </div>
      )}
    </div>
  );
}
