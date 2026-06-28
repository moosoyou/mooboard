"use client";

import { useEffect, useState } from "react";
import { useTrialDetail } from "@/lib/hooks";
import type { PipelineProgram } from "@/lib/biopharma/pipelineStats";
import { TrialChangeBadge } from "./trialChange/TrialChangeBadge";

const PINS_KEY = "mooboard.biopharma.pinnedTrials.v1";

function readPins(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(PINS_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function prettyStatus(s: string | null): string {
  if (!s) return "—";
  return s
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
function prettyPhases(phases: string[]): string {
  if (!phases.length) return "—";
  return phases
    .map((p) => p.replace(/^EARLY_PHASE1$/, "Early Phase 1").replace(/^PHASE(\d)$/, "Phase $1").replace(/_/g, " "))
    .join(" / ");
}

/** A labelled fact row; renders "—" (not a guess) when the value is absent. */
function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  const empty = value == null || value === "" || (Array.isArray(value) && value.length === 0);
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2 py-1.5 text-[12px]">
      <span className="text-text-faint">{label}</span>
      <span className="text-text-dim">{empty ? "—" : value}</span>
    </div>
  );
}

/**
 * Mooboard-native trial detail drawer — a factual source viewer (NO investment
 * interpretation). Opens on a pipeline chip click; ClinicalTrials.gov is a
 * secondary, new-tab action so the user never leaves the dashboard.
 */
export function TrialDrawer({
  program,
  company,
  symbol,
  onClose,
  onAddToWatch,
  watched,
}: {
  program: PipelineProgram | null;
  company: string;
  symbol: string;
  onClose: () => void;
  /** Add the company ticker to the Biopharma watchlist (in-app only). */
  onAddToWatch?: (symbol: string) => void;
  watched?: boolean;
}) {
  const trials = program?.trials ?? [];
  const [nct, setNct] = useState<string | null>(null);
  const [pins, setPins] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  // Reset the focused NCT whenever a new program opens.
  useEffect(() => {
    setNct(trials[0]?.nctId ?? null);
    setCopied(false);
  }, [program]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setPins(readPins()), [program]);
  // Close on Escape.
  useEffect(() => {
    if (!program) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [program, onClose]);

  const detail = useTrialDetail(nct);

  if (!program) return null;
  const d = detail.data;
  const pinned = nct ? pins.includes(nct) : false;

  function togglePin() {
    if (!nct) return;
    const next = pins.includes(nct) ? pins.filter((p) => p !== nct) : [...pins, nct];
    setPins(next);
    try {
      localStorage.setItem(PINS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  async function copyNct() {
    if (!nct) return;
    try {
      await navigator.clipboard.writeText(nct);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Trial detail">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden />
      <aside className="relative flex h-full w-full max-w-md flex-col overflow-hidden border-l border-border-strong bg-panel shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-text-faint">Trial detail · source viewer</div>
            <div className="mt-0.5 truncate text-sm font-semibold text-text">{program.asset}</div>
            <div className="mt-0.5 text-[11px] text-text-dim">
              {program.indication} · {program.phase} · <span className="num">{company}</span>{" "}
              <span className="num text-text-faint">({symbol})</span>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded border border-border px-2 py-1 text-text-faint hover:border-border-strong hover:text-text"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {/* Multiple trials → pick which NCT to view */}
          {trials.length > 1 && (
            <div className="mb-3">
              <div className="mb-1 text-[10px] uppercase tracking-wider text-text-faint">
                Trials · {trials.length}
              </div>
              <div className="flex flex-wrap gap-1">
                {trials.map((t) => (
                  <button
                    key={t.nctId}
                    onClick={() => setNct(t.nctId)}
                    aria-pressed={nct === t.nctId}
                    className={`num rounded border px-1.5 py-0.5 text-[10px] ${
                      nct === t.nctId ? "border-accent-2 bg-panel-2 text-text" : "border-border text-text-dim hover:text-text"
                    }`}
                  >
                    {t.nctId}
                  </button>
                ))}
              </div>
            </div>
          )}

          {detail.isLoading ? (
            <div className="py-6 text-center text-xs text-text-faint">Loading {nct} from ClinicalTrials.gov…</div>
          ) : d ? (
            <>
              <div className="text-[13px] font-medium leading-snug text-text">{d.title ?? "—"}</div>
              <div className="mt-3 divide-y divide-border/50">
                <Fact label="NCT ID" value={<span className="num">{d.nctId}</span>} />
                <Fact label="Status" value={prettyStatus(d.status)} />
                <Fact label="Phase" value={prettyPhases(d.phases)} />
                <Fact label="Lead sponsor" value={d.leadSponsor} />
                <Fact label="Collaborators" value={d.collaborators.length ? d.collaborators.join(", ") : null} />
                <Fact label="Enrollment" value={d.enrollment != null ? `${d.enrollment.toLocaleString()} participants` : null} />
                <Fact label="Conditions" value={d.conditions.length ? d.conditions.join(", ") : null} />
                <Fact label="Intervention(s)" value={d.interventions.length ? d.interventions.join(", ") : null} />
                <Fact label="Start" value={d.startDate} />
                <Fact label="Primary completion" value={d.primaryCompletionDate} />
                <Fact label="Study completion" value={d.completionDate} />
                <Fact
                  label="Primary endpoint(s)"
                  value={
                    d.primaryOutcomes.length ? (
                      <ul className="list-disc space-y-0.5 pl-4">
                        {d.primaryOutcomes.map((o, i) => (
                          <li key={i}>{o}</li>
                        ))}
                      </ul>
                    ) : null
                  }
                />
              </div>
              <div className="mt-3 text-[10px] text-text-faint">
                Source: ClinicalTrials.gov{d.lastUpdated ? ` · last updated ${d.lastUpdated}` : ""}
              </div>
            </>
          ) : (
            <div className="py-6 text-center text-xs text-text-faint">
              Couldn&apos;t load this trial right now. Open it on ClinicalTrials.gov below.
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
          <a
            href={d?.url ?? (nct ? `https://clinicaltrials.gov/study/${nct}` : "#")}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded border border-accent-2/40 bg-accent-2/10 px-2.5 py-1 text-[11px] font-medium text-accent-2 hover:bg-accent-2/20"
          >
            Open ClinicalTrials.gov ↗
          </a>
          <button
            onClick={copyNct}
            disabled={!nct}
            className="rounded border border-border px-2.5 py-1 text-[11px] text-text-dim hover:border-border-strong hover:text-text disabled:opacity-40"
          >
            {copied ? "Copied ✓" : "Copy NCT ID"}
          </button>
          <button
            onClick={togglePin}
            disabled={!nct}
            aria-pressed={pinned}
            className={`rounded border px-2.5 py-1 text-[11px] disabled:opacity-40 ${
              pinned ? "border-accent bg-accent/10 text-text" : "border-border text-text-dim hover:border-border-strong hover:text-text"
            }`}
          >
            {pinned ? "★ Pinned" : "☆ Pin trial"}
          </button>
          {pinned && nct && <TrialChangeBadge nctId={nct} />}
          {onAddToWatch && (
            <button
              onClick={() => onAddToWatch(symbol)}
              disabled={watched}
              className="rounded border border-border px-2.5 py-1 text-[11px] text-text-dim hover:border-border-strong hover:text-text disabled:opacity-40"
            >
              {watched ? "✓ In watchlist" : "+ Add to Biopharma watch"}
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
