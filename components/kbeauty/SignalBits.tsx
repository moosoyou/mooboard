"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Tone } from "@/lib/kbeauty/signalsText";

/**
 * Small pieces Release 2's sections share: a reading's tone as a class, a
 * neutral or tradable 0–100% share bar with a tick for the prior period, an
 * amber chip, and a section that folds shut on a phone.
 *
 * TONE → CLASS in one place, so a "caution" can never render as anything but
 * amber and a "neutral" never as a movement colour. Complete class strings:
 * Tailwind only generates a class it finds written out in the source.
 */

export const TONE_TEXT: Record<Tone, string> = {
  tradable: "text-tradable",
  caution: "text-caution",
  up: "text-up",
  down: "text-down",
  flat: "text-text-dim",
  neutral: "text-text-faint",
};

export const TONE_FILL: Record<Tone, string> = {
  tradable: "fill-tradable-mark",
  caution: "fill-caution-mark",
  up: "fill-up",
  down: "fill-down",
  flat: "fill-text-faint",
  neutral: "fill-text-faint",
};

/**
 * A share of 0–100% as a thin bar on a full-width track, with a faint tick at
 * the prior period's share. Neutral by default; blue only when the caller says
 * the thing measured can be bought today. The numbers are printed beside it by
 * the caller — the bar never carries a value on its own.
 */
export function ShareBar({ share, prior, tradable = false, label, className = "" }: { share: number | null; prior?: number | null; tradable?: boolean; label: string; className?: string }) {
  const pct = (x: number) => `${Math.max(0, Math.min(100, x * 100))}%`;
  return (
    <span role="img" aria-label={label} title={label} className={`relative block h-1.5 rounded-full bg-panel-2 ${className}`}>
      {share != null && <i className={`absolute inset-y-0 left-0 block rounded-full ${tradable ? "bg-tradable-mark" : "bg-text-dim"}`} style={{ width: pct(share) }} />}
      {prior != null && <i aria-hidden className="absolute -top-0.5 block h-2.5 w-0.5 -translate-x-1/2 rounded-sm bg-text-faint" style={{ left: pct(prior) }} />}
    </span>
  );
}

/** Amber, always: a chip exists to say this read is situationally weak. */
export function CautionChip({ label, title }: { label: string; title?: string }) {
  return (
    <span title={title} className="inline-block whitespace-nowrap rounded border border-caution-mark bg-caution-tint px-1 text-micro font-semibold text-caution">
      {label}
      {title && <span className="sr-only">: {title}</span>}
    </span>
  );
}

/**
 * A titled section that can fold shut — open by default where there is room
 * (the lg table), shut on a phone, where the driver card is already long. The
 * header is a real button, so the state is keyboard- and reader-reachable.
 */
export function Fold({ title, defaultOpen, children, aside }: { title: string; defaultOpen: boolean; children: ReactNode; aside?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="rounded-sm text-left text-micro font-semibold uppercase tracking-wider text-text-faint transition-colors hover:text-text-dim focus-visible:outline focus-visible:outline-1 focus-visible:outline-accent-2"
        >
          <span aria-hidden className={`mr-1 inline-block transition-transform ${open ? "rotate-90" : ""}`}>
            ▸
          </span>
          {title}
        </button>
        {aside}
      </div>
      {open && <div className="mt-1">{children}</div>}
    </section>
  );
}

/**
 * Whether the element is laid out at all (no `display: none` ancestor),
 * re-checked when the window resizes. The Companies tab renders its driver
 * card twice — in the lg table and in the phone cards, one hidden by CSS — so
 * a section that FETCHES checks this first, or the hidden copy would load data
 * nobody can see.
 */
export function useDisplayed<T extends HTMLElement>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const check = () => setShown(!!ref.current && ref.current.getClientRects().length > 0);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);
  return [ref, shown];
}
