"use client";

import { useEffect, useState } from "react";
import { HelixCore, WaveformDivider } from "./CockpitMotifs";

const VITAL_LABELS = ["S&P", "NASDAQ", "NBI", "VIX", "10Y", "DXY", "BTC", "GOLD"];
const DECK_LABELS = ["Equity", "Crypto", "Biopharma", "Catalysts"];

type BootState = "hidden" | "active" | "exiting";
type BootAct = "core" | "orbit" | "handoff";

const BOOT_SESSION_KEY = "mooboard.homeBoot.seen.v1";

/**
 * Home intro: a short first-session Helix Core identity layer. It reuses the
 * Mooboard cockpit motif without implying any real data scan or fabricated
 * source check. It is visual-only, dismissible, and reduced-motion safe.
 */
export function MooboardBootLayer() {
  const [state, setState] = useState<BootState>("hidden");
  const [act, setAct] = useState<BootAct>("core");

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (window.sessionStorage.getItem(BOOT_SESSION_KEY) === "1") return;
    window.sessionStorage.setItem(BOOT_SESSION_KEY, "1");

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setState("active");
      const done = window.setTimeout(() => setState("hidden"), 180);
      return () => window.clearTimeout(done);
    }

    setState("active");
    setAct("core");

    const orbit = window.setTimeout(() => setAct("orbit"), 360);
    const handoff = window.setTimeout(() => setAct("handoff"), 760);
    const exit = window.setTimeout(() => setState("exiting"), 1120);
    const done = window.setTimeout(() => setState("hidden"), 1280);

    return () => {
      window.clearTimeout(orbit);
      window.clearTimeout(handoff);
      window.clearTimeout(exit);
      window.clearTimeout(done);
    };
  }, []);

  if (state === "hidden") return null;

  const dismiss = () => setState("hidden");

  const status =
    act === "core"
      ? "Initializing Mooboard Lens…"
      : act === "orbit"
        ? "Aligning market vitals"
        : "Preparing PM Lens cockpit";

  return (
    <div
      aria-label="Mooboard intro. Click or press Skip to dismiss."
      className={`mooboard-boot fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-bg ${state === "exiting" ? "mooboard-boot-exit" : ""}`}
      data-act={act}
      onClick={dismiss}
    >
      <div aria-hidden className="absolute inset-0 cockpit-grid opacity-70" />
      <div aria-hidden className="mooboard-boot-field absolute inset-0" />
      <div aria-hidden className="mooboard-boot-warmth absolute inset-0" />
      <div aria-hidden className="mooboard-boot-helix absolute inset-x-[-12%] top-1/2 h-40 -translate-y-1/2" />
      <div aria-hidden className="mooboard-boot-ring mooboard-boot-ring-outer absolute left-1/2 top-1/2 h-[620px] w-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/12" />
      <div aria-hidden className="mooboard-boot-ring mooboard-boot-ring-mid absolute left-1/2 top-1/2 h-[430px] w-[430px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent-3/14" />
      <div aria-hidden className="mooboard-boot-ring mooboard-boot-ring-inner absolute left-1/2 top-1/2 h-[292px] w-[292px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent/18" />

      <section className="relative z-[1] flex w-[min(92vw,560px)] flex-col items-center px-6 text-center">
        <button
          type="button"
          className="absolute right-2 top-0 rounded-full border border-border bg-panel/70 px-2 py-1 text-[10px] uppercase tracking-wider text-text-faint backdrop-blur transition hover:border-accent/40 hover:text-text"
          onClick={(event) => {
            event.stopPropagation();
            dismiss();
          }}
        >
          Skip
        </button>
        <div className="mooboard-boot-stage relative mb-6 aspect-square w-[min(72vw,318px)]">
          <div
            className="mooboard-boot-core absolute inset-3 rounded-full border border-accent/20 bg-panel/30 backdrop-blur-md"
            style={{
              boxShadow: "0 0 92px -24px color-mix(in srgb, var(--accent) 72%, transparent)",
            }}
          >
            <span aria-hidden className="absolute inset-3 rounded-full border border-accent/10" />
            <span aria-hidden className="absolute inset-8 rounded-full border border-accent-3/14" />
            <span aria-hidden className="absolute inset-[31%] rounded-full bg-accent/5 blur-xl" />
            <HelixCore className="absolute inset-[11%] text-accent" />
            <span aria-hidden className="mooboard-boot-sweep absolute left-[8%] right-[8%] top-1/2 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-accent to-transparent" />
            {VITAL_LABELS.map((label, index) => {
              const deg = index * 45;
              return (
                <span
                  key={label}
                  className="mooboard-boot-node absolute left-1/2 top-1/2 flex h-5 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-bg/75 font-mono text-[8px] uppercase tracking-wider text-text-faint shadow-[0_0_18px_-10px_var(--accent)] backdrop-blur-sm"
                  style={{
                    transform: `translate(-50%, -50%) rotate(${deg}deg) translateY(-150px) rotate(${-deg}deg)`,
                    animationDelay: `${280 + index * 42}ms`,
                  }}
                >
                  {label}
                </span>
              );
            })}
          </div>

          {DECK_LABELS.map((label, index) => (
            <span
              key={label}
              aria-hidden
              className="mooboard-boot-deck-chip absolute rounded-2xl border border-accent/16 bg-panel/55 px-3 py-1.5 text-[9px] uppercase tracking-[0.18em] text-text-faint shadow-[0_18px_42px_-30px_var(--accent)] backdrop-blur-md"
              style={{ animationDelay: `${760 + index * 52}ms` }}
            >
              {label}
            </span>
          ))}
        </div>

        <p className="mooboard-boot-kicker text-[10px] uppercase tracking-[0.26em] text-text-faint">
          Local-first · Source-backed
        </p>
        <h2 className="mooboard-boot-title mt-2 min-h-[1.35em] text-xl font-semibold tracking-tight text-text sm:text-2xl">
          {status}
        </h2>
        <p className="mt-2 text-sm text-text-dim">PM Lens Command Deck</p>
        <WaveformDivider className="mooboard-boot-wave mt-5 max-w-xs" />
      </section>
    </div>
  );
}
