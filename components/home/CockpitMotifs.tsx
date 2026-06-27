"use client";

/**
 * Decorative cockpit motifs for the PM Lens monitor wall — AIDD/biotech +
 * market-instrument visual grammar (molecular nodes, ECG/waveform, timeline
 * ticks, an empty exposure radar). Every motif is purely structural: aria-hidden,
 * pointer-events:none, low opacity, and carries NO data. Nothing here implies a
 * value, count, weight, or signal.
 */

/** Four thin monitor-frame brackets, tinted by the card accent. */
export function CornerBrackets() {
  return (
    <>
      <span className="corner-bracket left-1.5 top-1.5 border-l border-t" />
      <span className="corner-bracket right-1.5 top-1.5 border-r border-t" />
      <span className="corner-bracket bottom-1.5 left-1.5 border-b border-l" />
      <span className="corner-bracket bottom-1.5 right-1.5 border-b border-r" />
    </>
  );
}

/** A thin highlight bar that sweeps the panel on hover (paused at rest). */
export function Sheen() {
  return (
    <span
      aria-hidden
      className="cockpit-sheen pointer-events-none absolute inset-x-0 top-0 z-0 h-8 opacity-40"
      style={{
        background:
          "linear-gradient(to bottom, transparent, color-mix(in srgb, var(--card-accent) 22%, transparent), transparent)",
      }}
    />
  );
}

/** Thin ECG / market-waveform divider line. */
export function WaveformDivider({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 240 12"
      preserveAspectRatio="none"
      className={`h-2.5 w-full text-accent ${className}`}
    >
      <path
        d="M0 6 H70 l6 -4 l5 8 l5 -8 l4 4 H150 l8 -5 l4 5 H240"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        opacity="0.5"
      />
    </svg>
  );
}

/** Faint molecular / node cluster — biopharma AIDD cue. */
export function MoleculeMotif() {
  return (
    <svg aria-hidden viewBox="0 0 120 120" className="h-full w-full text-accent-3">
      <g stroke="currentColor" strokeWidth="1" opacity="0.5" fill="none">
        <path d="M30 86 L54 60 L86 50 M54 60 L48 30 M86 50 L100 78 M48 30 L74 22" />
      </g>
      <g fill="currentColor" opacity="0.7">
        <circle cx="30" cy="86" r="3.2" />
        <circle cx="54" cy="60" r="4" />
        <circle cx="86" cy="50" r="3.4" />
        <circle cx="48" cy="30" r="2.6" />
        <circle cx="100" cy="78" r="2.4" />
        <circle cx="74" cy="22" r="2.2" />
      </g>
    </svg>
  );
}

/** Faint instrument-node cluster — market-vitals cue (no labels, no data). */
export function NodeClusterMotif() {
  const nodes = [12, 30, 52, 70, 92, 110, 132, 150];
  return (
    <svg aria-hidden viewBox="0 0 162 60" className="h-full w-full text-accent">
      <path
        d="M6 40 H156"
        stroke="currentColor"
        strokeWidth="1"
        opacity="0.25"
        fill="none"
      />
      {nodes.map((x, i) => (
        <g key={x} fill="currentColor" opacity="0.55">
          <line x1={x} y1="40" x2={x} y2={40 - (8 + (i % 3) * 6)} stroke="currentColor" strokeWidth="1" />
          <circle cx={x} cy={40 - (8 + (i % 3) * 6)} r="2.3" />
        </g>
      ))}
    </svg>
  );
}

/** Faint calendar/timeline tick motif — catalysts cue. */
export function TimelineMotif() {
  const ticks = Array.from({ length: 14 }, (_, i) => 8 + i * 12);
  return (
    <svg aria-hidden viewBox="0 0 176 40" className="h-full w-full text-accent">
      <path d="M4 30 H172" stroke="currentColor" strokeWidth="1" opacity="0.3" fill="none" />
      {ticks.map((x, i) => (
        <line
          key={x}
          x1={x}
          y1="30"
          x2={x}
          y2={i % 4 === 0 ? 14 : 22}
          stroke="currentColor"
          strokeWidth="1"
          opacity={i % 4 === 0 ? 0.6 : 0.35}
        />
      ))}
    </svg>
  );
}

/**
 * Empty exposure radar shell — concentric rings + four labeled axes
 * (Factor / Theme / Geography / Catalyst) with NO plotted area. This is a
 * structural placeholder only: it must never render a computed exposure shape.
 */
export function RadarShell({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 200 168" className={`text-accent-3 ${className}`}>
      <g fill="none" stroke="currentColor" opacity="0.35" strokeWidth="1">
        <circle cx="100" cy="84" r="22" />
        <circle cx="100" cy="84" r="44" />
        <circle cx="100" cy="84" r="66" />
        <line x1="100" y1="18" x2="100" y2="150" />
        <line x1="34" y1="84" x2="166" y2="84" />
      </g>
      <g
        fill="var(--text-faint)"
        fontSize="9"
        fontWeight="600"
        textAnchor="middle"
        style={{ letterSpacing: "0.08em" }}
      >
        <text x="100" y="13">FACTOR</text>
        <text x="100" y="164">GEOGRAPHY</text>
        <text x="180" y="87">CAT.</text>
        <text x="20" y="87">THEME</text>
      </g>
    </svg>
  );
}

/**
 * Mooboard Lens — the hero focal element. A reticle of partial concentric arcs +
 * crosshair ticks with orbit nodes and a market/ECG pulse line crossing through
 * it (cyan reticle, violet bio-node accent). Deliberately NOT a filled circle /
 * arc-reactor — it's an open instrument reticle that reads as "lens", carries no
 * data, and is purely structural.
 */
export function LensReticle({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 220 220" className={className}>
      <g className="text-accent" stroke="currentColor" fill="none" strokeLinecap="round">
        {/* Open reticle arcs (gaps make it read as a lens, not a solid ring). */}
        <path d="M110 26 A84 84 0 0 1 194 110" strokeWidth="1" opacity="0.45" />
        <path d="M110 194 A84 84 0 0 1 26 110" strokeWidth="1" opacity="0.45" />
        <circle cx="110" cy="110" r="62" strokeWidth="0.75" opacity="0.3" strokeDasharray="2 5" />
        <circle cx="110" cy="110" r="38" strokeWidth="0.75" opacity="0.35" />
        {/* Crosshair ticks */}
        <line x1="110" y1="14" x2="110" y2="30" strokeWidth="1" opacity="0.5" />
        <line x1="110" y1="190" x2="110" y2="206" strokeWidth="1" opacity="0.5" />
        <line x1="14" y1="110" x2="30" y2="110" strokeWidth="1" opacity="0.5" />
        <line x1="190" y1="110" x2="206" y2="110" strokeWidth="1" opacity="0.5" />
      </g>
      {/* Market / ECG pulse line through the lens */}
      <path
        className="text-accent"
        d="M20 118 H78 l8 -22 l7 40 l6 -30 l5 12 H134 l9 -16 l6 16 H200"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.25"
        opacity="0.55"
      />
      {/* Orbit / molecular nodes */}
      <g className="text-accent-3" fill="currentColor">
        <circle cx="172" cy="64" r="2.6" opacity="0.8" />
        <circle cx="48" cy="156" r="2.2" opacity="0.7" />
        <circle cx="156" cy="150" r="1.8" opacity="0.6" />
        <circle cx="110" cy="110" r="2.4" opacity="0.85" />
      </g>
    </svg>
  );
}

/**
 * Mooboard Helix Core — the central command-deck anchor. A DNA double helix
 * (cyan + violet strands with base-pair rungs and molecular nodes) fused with a
 * market/ECG pulse line, set on a faint instrument ring. AIDD/biotech identity
 * fused with a market cockpit — deliberately NOT an arc-reactor/holо-ring. No
 * data; structural only. Reusable for the future boot layer.
 */
export function HelixCore({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 200 200" className={className}>
      {/* Instrument rings the vitals orbit conceptually sits on. */}
      <g fill="none" className="text-accent" opacity="0.25">
        <circle cx="100" cy="100" r="86" stroke="currentColor" strokeWidth="0.75" strokeDasharray="2 6" />
        <circle cx="100" cy="100" r="70" stroke="currentColor" strokeWidth="0.5" />
      </g>
      {/* Base-pair rungs between the two strands. */}
      <g className="text-text-faint" stroke="currentColor" strokeWidth="1" opacity="0.4">
        <line x1="123" y1="58" x2="77" y2="58" />
        <line x1="130" y1="78" x2="70" y2="78" />
        <line x1="70" y1="122" x2="130" y2="122" />
        <line x1="77" y1="142" x2="123" y2="142" />
      </g>
      {/* Strand A (cyan) and strand B (violet) — phase-shifted, crossing at the
          vertical centre line for a double-helix read. */}
      <path
        className="text-accent"
        d="M100 36 C 132 52, 132 84, 100 100 C 68 116, 68 148, 100 164"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        opacity="0.85"
        strokeLinecap="round"
      />
      <path
        className="text-accent-3"
        d="M100 36 C 68 52, 68 84, 100 100 C 132 116, 132 148, 100 164"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        opacity="0.85"
        strokeLinecap="round"
      />
      {/* Molecular nodes on the strands. */}
      <g fill="currentColor">
        <g className="text-accent">
          <circle cx="100" cy="36" r="2.6" />
          <circle cx="129" cy="70" r="2.2" />
          <circle cx="71" cy="130" r="2.2" />
        </g>
        <g className="text-accent-3">
          <circle cx="71" cy="70" r="2.2" />
          <circle cx="129" cy="130" r="2.2" />
          <circle cx="100" cy="164" r="2.6" />
        </g>
      </g>
      {/* Market / ECG pulse threading through the core. */}
      <path
        className="text-accent"
        d="M22 100 H72 l6 -16 l6 30 l5 -22 l4 8 H128 l8 -12 l5 12 H178"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        opacity="0.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Faint double-curve (helix-ish) backdrop for the hero. */
export function HelixBg({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 600 120"
      preserveAspectRatio="none"
      className={`text-accent ${className}`}
    >
      <g fill="none" stroke="currentColor" strokeWidth="1" opacity="0.18">
        <path d="M0 30 C150 90 250 90 400 30 S650 -30 800 30" />
        <path d="M0 90 C150 30 250 30 400 90 S650 150 800 90" />
      </g>
      <g stroke="currentColor" strokeWidth="0.75" opacity="0.12">
        <line x1="80" y1="48" x2="80" y2="72" />
        <line x1="200" y1="60" x2="200" y2="62" />
        <line x1="320" y1="48" x2="320" y2="72" />
        <line x1="440" y1="60" x2="440" y2="62" />
      </g>
    </svg>
  );
}
