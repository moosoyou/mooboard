import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { EXPRESSION_CHIP, MOVEMENT_TONE, isTradable, markTone, moveText, movementText, railShadow, READ_COVERAGE_WARN, TICKER_CHIP, UNREAD_HATCH } from "../signal";
import { FLAT_YOY } from "../trade";
import { MIX_DIM_MAX_TINT, MIX_LEAN, mixSubTone, mixTint } from "../tradeMix";
import type { Expression } from "../types";

const STATES: Expression[] = ["direct", "diluted", "ipo_pending", "none_private", "unresolved"];
const ROOT = path.resolve(__dirname, "../../..");
const COMPONENTS = path.join(ROOT, "components/kbeauty");
const CSS = fs.readFileSync(path.join(ROOT, "app/globals.css"), "utf8");

/**
 * THE BUG THIS MODULE EXISTS TO PREVENT. In dark mode every theme accent was
 * grey, so "IPO pending" — a watch item — and "parent not verified" — a
 * refusal to guess — rendered as the SAME grey chip. Two states that mean
 * opposite things for a reader must never share a look again.
 */
describe("ownership chips", () => {
  it("gives every state its own look", () => {
    const seen = new Map<string, Expression>();
    for (const s of STATES) {
      const cls = EXPRESSION_CHIP[s].cls;
      expect(seen.get(cls), `${s} looks exactly like ${seen.get(cls)}`).toBeUndefined();
      seen.set(cls, s);
    }
  });

  it("keeps a watch item and a refusal to guess apart in hue, not only in wording", () => {
    expect(EXPRESSION_CHIP.ipo_pending.cls).toContain("tradable");
    expect(EXPRESSION_CHIP.unresolved.cls).toContain("caution");
    expect(EXPRESSION_CHIP.ipo_pending.cls).not.toContain("caution");
  });

  it("spends the tradable hue only on states you can buy or are about to", () => {
    for (const s of STATES) {
      const wantsBlue = s === "direct" || s === "diluted" || s === "ipo_pending";
      expect(EXPRESSION_CHIP[s].cls.includes("tradable"), s).toBe(wantsBlue);
    }
  });

  it("draws the ownership ladder as one hue weakening: filled, outlined, dashed", () => {
    expect(EXPRESSION_CHIP.direct.cls).toContain("bg-tradable-tint");
    expect(EXPRESSION_CHIP.diluted.cls).not.toContain("bg-");
    expect(EXPRESSION_CHIP.diluted.cls).not.toContain("dashed");
    expect(EXPRESSION_CHIP.ipo_pending.cls).toContain("border-dashed");
  });

  it("gives a private owner no signal hue at all", () => {
    expect(EXPRESSION_CHIP.none_private.cls).not.toMatch(/tradable|caution|up|down/);
  });

  it("labels and explains every state", () => {
    const labels = new Set(STATES.map((s) => EXPRESSION_CHIP[s].label));
    expect(labels.size).toBe(STATES.length);
    for (const s of STATES) expect(EXPRESSION_CHIP[s].title.length, s).toBeGreaterThan(20);
  });
});

describe("what counts as tradable", () => {
  it("is direct and diluted only — an IPO in preparation is a watch item, not an exposure", () => {
    expect(STATES.filter(isTradable)).toEqual(["direct", "diluted"]);
    expect(isTradable(null)).toBe(false);
    expect(isTradable(undefined)).toBe(false);
  });

  it("colours an owner's marks blue only when it can be bought", () => {
    expect(markTone("direct").fill).toBe("fill-tradable");
    expect(markTone("direct").bg).toBe("bg-tradable-mark");
    expect(markTone("none_private").fill).toBe("fill-text");
    expect(markTone("ipo_pending").fill).toBe("fill-text");
  });

  it("gives the matrix rail a distinct signal per group", () => {
    expect(railShadow("direct")).toContain("--tradable-mark");
    expect(railShadow("diluted")).toBe(railShadow("direct"));
    expect(railShadow("ipo_pending")).toContain("color-mix");
    // A parent not established is neutral — and its callers draw no rail at all (ownerEstablished).
    expect(railShadow("unresolved")).toBe(railShadow("none_private"));
    expect(railShadow("none_private")).toContain("--border");
    expect(railShadow(null)).toBe(railShadow("none_private"));
  });

  it("warns on coverage at a stated threshold", () => {
    expect(READ_COVERAGE_WARN).toBeGreaterThan(0.5);
    expect(READ_COVERAGE_WARN).toBeLessThan(1);
  });
});

describe("tickers and returns", () => {
  it("draws a buyable ticker exactly like the DIRECT ownership chip", () => {
    expect(TICKER_CHIP).toBe(EXPRESSION_CHIP.direct.cls);
    expect(TICKER_CHIP).toContain("tradable");
  });

  it("paints a return green or red only when it shows as a move", () => {
    expect(moveText(0.012)).toBe("text-up");
    expect(moveText(-0.012)).toBe("text-down");
    // Rounds to 0.0% at one decimal: a coloured "+0.0%" claims a move nobody can see.
    expect(moveText(0.0004)).toBe("text-text-dim");
    expect(moveText(-0.0004)).toBe("text-text-dim");
    expect(moveText(null)).toBe("text-text-dim");
    expect(moveText(Number.NaN)).toBe("text-text-dim");
  });
});

/**
 * Movement on the Exports tab: green up, red down, and a GREY flat band — a
 * third state, so a +0.3% month cannot light a cell green.
 */
describe("movement tones", () => {
  it("gives up, down and flat each their own look, in their own hue only", () => {
    const tints = new Set(Object.values(MOVEMENT_TONE).map((t) => t.tint));
    expect(tints.size).toBe(3);
    expect(MOVEMENT_TONE.up.text).toBe("text-up");
    expect(MOVEMENT_TONE.down.text).toBe("text-down");
    expect(MOVEMENT_TONE.up.tint).toContain("bg-up");
    expect(MOVEMENT_TONE.down.tint).toContain("bg-down");
    for (const k of ["text", "tint", "fill", "swatch"] as const) {
      expect(MOVEMENT_TONE.flat[k], `flat ${k}`).not.toMatch(/\b(?:text|bg|fill)-(?:up|down)\b|tradable|caution/);
    }
    for (const t of Object.values(MOVEMENT_TONE)) expect(`${t.text} ${t.tint} ${t.fill} ${t.swatch}`).not.toMatch(/tradable|caution|accent/);
    // A legend key is the same shade as the mark it explains.
    for (const t of Object.values(MOVEMENT_TONE)) expect(t.swatch.replace(/^bg-/, "")).toBe(t.fill.replace(/^fill-/, ""));
  });

  it("names the flat band by the fold's own threshold", () => {
    expect(MOVEMENT_TONE.flat.label).toContain(`${Math.round(FLAT_YOY * 100)}%`);
    expect(movementText(null)).not.toMatch(/up|down/);
  });

  it("hatches an unread period in the caution hue", () => {
    expect(UNREAD_HATCH).toContain("--caution-mark");
  });
});

/**
 * Regression guards on the components themselves. Cheap, and they catch the
 * exact drift that produced the bug: a local copy of the chip map, or a grey
 * accent standing in for meaning.
 */
describe("the K-Beauty panels", () => {
  const files = fs.readdirSync(COMPONENTS).filter((f) => f.endsWith(".tsx"));
  const src = (f: string) => fs.readFileSync(path.join(COMPONENTS, f), "utf8");

  it("define the ownership chip in exactly one place", () => {
    for (const f of files) {
      expect(src(f), `${f} carries its own copy of EXPRESSION_CHIP`).not.toMatch(/const EXPRESSION_CHIP\b/);
    }
  });

  it("never use the grey accent that collapsed three meanings into one", () => {
    for (const f of files) expect(src(f), f).not.toContain("accent-3");
  });

  it("keep the app accent for interface state only, never for a ticker", () => {
    for (const f of files) {
      expect(src(f), `${f} colours a ticker with the interface accent`).not.toMatch(
        /text-accent-2[^"`]*">\s*\{[^}]*ticker/,
      );
    }
  });

  /**
   * A trade flow is not something you can buy, so the Exports tab never wears
   * the tradable blue; and it reaches green/red only through MOVEMENT_TONE, so
   * the flat band cannot be skipped by a hand-written class.
   */
  it("keep the Exports tab off the tradable hue and route its movement colours through signal.ts", () => {
    const exportsFiles = files.filter((f) => f.startsWith("Exports"));
    expect(exportsFiles.length, "no Exports components found").toBeGreaterThan(0);
    for (const f of exportsFiles) {
      const s = src(f);
      expect(s, `${f} uses the tradable hue`).not.toMatch(/\b(?:text|bg|fill|stroke|border|ring|outline|from|to|via)-tradable|--tradable|markTone|MARK_TONE|EXPRESSION_CHIP|railShadow/);
      expect(s, `${f} writes a movement class by hand`).not.toMatch(/\b(?:text|bg|fill|stroke|border)-(?:up|down)\b/);
    }
  });

  /**
   * A failed or unread read is a caution, never the down-red, which means
   * "fell". Matched across the whole JSX element, not one line: the first
   * version of this guard checked a single line and missed two failures whose
   * className and message sat on adjacent lines — which is exactly how JSX is
   * usually formatted.
   */
  it("do not paint a failed or unread read in the down-red, which means 'fell'", () => {
    const FAILURE = /unread|failed|failure|couldn[’']t|not one carried|hydration/i;
    for (const f of files) {
      const s = src(f);
      for (const m of s.matchAll(/text-down[^>]*>([\s\S]{0,600}?)<\//g)) {
        expect(FAILURE.test(m[1]), `${f}: text-down on "${m[1].trim().slice(0, 60)}"`).toBe(false);
      }
    }
  });
});

/**
 * The Companies tab: blue only for the ticker, green/red only for a
 * DIFFERENCE (outgrowth, excess return) and only through `moveText`, amber
 * only where a read is situationally weak — decided in companiesView.ts, not
 * by a hand-written class. The sparkline and the revenue mix bar are
 * neutral: a stock line in a signal hue would claim a move, a region in a
 * hue would claim a meaning the board has no hue left for.
 */
describe("the Companies panel", () => {
  const src = fs.readFileSync(path.join(COMPONENTS, "CompaniesPanel.tsx"), "utf8");
  const view = fs.readFileSync(path.join(ROOT, "lib/kbeauty/companiesView.ts"), "utf8");

  it("chips its tickers with the shared ticker chip, and spends blue nowhere else", () => {
    expect(src).toMatch(/TICKER_CHIP/);
    expect(src).not.toMatch(/const TICKER_CHIP\b/);
    expect(src).not.toMatch(/\b(?:text|bg|fill|stroke|border|ring|outline)-tradable|--tradable|markTone|MARK_TONE|railShadow/);
  });

  it("draws the sparkline and the mix bar without a signal hue", () => {
    expect(src).not.toMatch(/(stroke|fill)-(up|down|tradable|caution)\b/);
    expect(src).not.toMatch(/var\(--(up|down|tradable|caution)/);
    expect(src).toMatch(/className="stroke-text"/); // the stock
    expect(src).toMatch(/stroke-faint-mark[^>]*strokeDasharray/); // its index, dashed grey
    expect(src).toMatch(/color-mix\(in srgb, var\(--text\)/); // the bar's one-grey ramp
  });

  it("colours differences only through moveText, and never writes a movement class by hand", () => {
    expect(src).toMatch(/moveText\(/);
    expect(src).not.toMatch(/["'`\s]text-(up|down)\b/);
    expect(view).not.toMatch(/text-(up|down)\b/);
  });

  it("keeps interface state on accent-2 and never colours a number with it", () => {
    expect(src).toMatch(/accent-2/);
    expect(src).not.toMatch(/text-accent-2[^"`]*"[^>]*>\s*\{(?:pct|pp|usdMn)\(/);
  });

  it("decides its one caution in the view module, so the rule is tested — never a flag for something incomplete", () => {
    // The only amber chip is about a complete comparison (every compared line on a composite comparator).
    expect(view).toMatch(/export function rowCautions/);
    expect(view).toContain('label: "Composite only"');
    expect(view).not.toMatch(/caution: true/);
    expect(src).toMatch(/row\.cautions\.map/);
    // The panel reads the flag; it does not invent one from a value.
    expect(src).not.toMatch(/text-caution[^}]*(?:< 0|> 0)/);
  });
});

/**
 * The Overview: one screen across every source, so it is where a stray hue
 * would mislead most readers at once. Blue only for a ticker (the shared
 * chip), green/red only for movement and only through signal.ts (so the flat
 * bands hold), amber only where a module decided a read is thin, neutral
 * charts, and no composite score anywhere — not in the panel, not in the
 * modules behind it.
 */
describe("the Overview panel", () => {
  const src = fs.readFileSync(path.join(COMPONENTS, "OverviewPanel.tsx"), "utf8");
  const derive = fs.readFileSync(path.join(ROOT, "lib/kbeauty/overview.ts"), "utf8");
  const text = fs.readFileSync(path.join(ROOT, "lib/kbeauty/overviewText.ts"), "utf8");
  const visit = fs.readFileSync(path.join(ROOT, "lib/kbeauty/useOverviewVisit.ts"), "utf8");

  it("spends blue only on a ticker, through the shared chips", () => {
    expect(src).toMatch(/TICKER_CHIP/);
    expect(src).not.toMatch(/const (TICKER_CHIP|EXPRESSION_CHIP)\b/);
    expect(src).not.toMatch(/\b(?:text|bg|fill|stroke|border|ring|outline)-tradable|--tradable|markTone|MARK_TONE|railShadow/);
  });

  it("colours movement only through signal.ts, never with a hand-written class", () => {
    expect(src).toMatch(/MOVEMENT_TONE\[/);
    expect(src).toMatch(/moveText\(/);
    expect(src).not.toMatch(/["'`\s](?:text|bg|fill|stroke|border)-(?:up|down)\b/);
    for (const m of [derive, text]) expect(m).not.toMatch(/\b(?:text|bg|fill|stroke)-(?:up|down|tradable|caution)\b/);
  });

  it("draws its sparkline and bar strip without a signal hue", () => {
    expect(src).not.toMatch(/(stroke|fill)-(up|down|tradable|caution)\b/);
    expect(src).not.toMatch(/var\(--(up|down|tradable|caution)/);
    expect(src).toMatch(/className="stroke-text"/); // the K-beauty line
    expect(src).toMatch(/stroke-faint-mark"[^>]*strokeDasharray/); // the indices, dashed and dotted grey
  });

  it("wears no amber: a read that is not complete is left out, never flagged", () => {
    expect(src).not.toMatch(/\b(?:text|bg|border|fill|stroke)-caution/);
    // The template module carries no caution flag at all; the shelf windows' own `caution` (overview.ts) is a gate
    // input — a change it gates is blank on the face.
    expect(text).not.toMatch(/caution/);
  });

  it("keeps interface state on accent-2 and never colours a number with it", () => {
    expect(src).toMatch(/hover:text-accent-2/);
    expect(src).not.toMatch(/text-accent-2[^"`]*"[^>]*>\s*\{(?:formatPct|formatPp|formatUsd|slots)\(/);
  });

  it("has no composite score — nothing named one, nothing summing directions", () => {
    for (const f of [src, derive, text]) expect(f).not.toMatch(/\b(?:score|composite)\s*[:=(]/i);
    expect(derive).not.toMatch(/agreements?\s*\+=|\.filter\([^)]*=== "agree"\)\.length/);
    expect(src).toMatch(/no composite score/);
  });

  it("prints every 'Reads as' sentence with its limit, from the template module only", () => {
    expect(src).toMatch(/\{r\.text\}[\s\S]{0,400}\{r\.limit\}/);
    expect(src).not.toMatch(/ReadsAsBlock r=\{\{/);
  });

  it("touches localStorage only inside try blocks, and only in the visit hook", () => {
    expect(src).not.toMatch(/localStorage/);
    const uses = [...visit.matchAll(/window\.localStorage\.\w+/g)];
    expect(uses.length).toBeGreaterThan(1);
    for (const u of uses) expect(visit.slice(Math.max(0, u.index! - 80), u.index), u[0]).toMatch(/try \{\s*(?:raw = )?$/);
  });
});

/**
 * The accessibility claims in globals.css, computed rather than asserted.
 * Text shades must clear WCAG 4.5:1 on the panel they sit on and mark shades
 * 3:1, in BOTH themes — light mode needs its own darker text shades precisely
 * because the mark shades fall short as small text on porcelain.
 */
describe("signal colours meet contrast in both themes", () => {
  const block = (sel: RegExp) => {
    const m = CSS.match(sel);
    if (!m) throw new Error(`theme block not found: ${sel}`);
    return m[1];
  };
  const dark = block(/:root\s*\{([\s\S]*?)\n\}/);
  const light = block(/\[data-theme="light"\]\s*\{([\s\S]*?)\n\}/);
  const token = (b: string, name: string) => {
    const m = b.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
    if (!m) throw new Error(`--${name} missing`);
    return m[1];
  };
  /** An rgba() tint composited over an opaque hex surface, as the chip draws it. */
  const over = (b: string, tintName: string, surface: string) => {
    const m = b.match(new RegExp(`--${tintName}:\\s*rgba\\(([^)]+)\\)`));
    if (!m) throw new Error(`--${tintName} missing`);
    const [r, g, bl, a] = m[1].split(",").map((x) => Number(x.trim()));
    const s = [1, 3, 5].map((i) => parseInt(surface.slice(i, i + 2), 16));
    return "#" + [r, g, bl].map((c, i) => Math.round(a * c + (1 - a) * s[i]).toString(16).padStart(2, "0")).join("");
  };
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };

  for (const [theme, b] of [["dark", dark], ["light", light]] as const) {
    it(`${theme}: text shades clear 4.5:1 and mark shades 3:1 on the panel`, () => {
      const panel = token(b, "panel");
      for (const name of ["tradable", "caution"]) {
        expect(ratio(token(b, name), panel), `${theme} --${name}`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(token(b, `${name}-mark`), panel), `${theme} --${name}-mark`).toBeGreaterThanOrEqual(3);
      }
    });

    // A chip's label sits on its own tint, and a selected roster row puts that
    // tint over the darker panel-2. Light-mode amber cleared the bare panel and
    // failed there, at 4.2:1, before this was checked.
    it(`${theme}: chip labels clear 4.5:1 on their tint over either panel`, () => {
      for (const surface of ["panel", "panel-2"]) {
        for (const name of ["tradable", "caution"]) {
          const bg = over(b, `${name}-tint`, token(b, surface));
          expect(ratio(token(b, name), bg), `${theme} --${name} on its tint over --${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }

  it("registers every role as a utility colour", () => {
    for (const name of ["tradable", "tradable-mark", "tradable-tint", "caution", "caution-mark", "caution-tint"]) {
      expect(CSS, name).toContain(`--color-${name}: var(--${name});`);
    }
  });
});

/**
 * The K-beauty board's own text shades (globals.css, `[data-board="kbeauty"]`):
 * light-mode up and down read 3.35:1 and 4.37:1 as text on the porcelain
 * panel, and faint 2.98:1 light and 2.93:1 dark. Scoped to the board — the
 * global tokens other boards read are unchanged — with the marks kept on their
 * own `-mark` shades, faint's included: lifted for text, light faint sits 5.3
 * from dim (OKLab ΔE ×100), so a faint mark beside a dim one would merge.
 */
describe("the K-beauty board's text shades", () => {
  const blockOf = (sel: RegExp) => {
    const m = CSS.match(sel);
    if (!m) throw new Error(`block not found: ${sel}`);
    return m[1];
  };
  const tok = (b: string, name: string) => {
    const m = b.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
    if (!m) throw new Error(`--${name} missing`);
    return m[1];
  };
  const lum = (hex: string) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const dark = blockOf(/:root\s*\{([\s\S]*?)\n\}/);
  const light = blockOf(/\[data-theme="light"\]\s*\{([\s\S]*?)\n\}/);
  const kb = blockOf(/\n\[data-board="kbeauty"\]\s*\{([\s\S]*?)\n\}/);
  const kbLight = blockOf(/\[data-theme="light"\] \[data-board="kbeauty"\]\s*\{([\s\S]*?)\n\}/);

  it("light: up and down text clear 4.5:1 on both panels; their marks keep the global shades, ≥ 3:1", () => {
    for (const name of ["up", "down"]) {
      for (const surface of ["panel", "panel-2"]) expect(ratio(tok(kbLight, name), tok(light, surface)), `${name} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      expect(tok(light, `${name}-mark`), name).toBe(tok(light, name));
      expect(ratio(tok(light, `${name}-mark`), tok(light, "panel")), `${name}-mark`).toBeGreaterThanOrEqual(3);
      expect(tok(dark, `${name}-mark`), name).toBe(tok(dark, name));
      expect(CSS).toContain(`--color-${name}-mark: var(--${name}-mark);`);
    }
    // Dark-mode up and down already clear 4.5:1: the board keeps them.
    expect(kb).not.toMatch(/--(up|down):/);
  });

  it("faint clears 4.5:1 on the panel in both themes, and stays a step below dim", () => {
    expect(ratio(tok(kb, "text-faint"), tok(dark, "panel"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(tok(kb, "text-faint"), tok(dark, "panel-2"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(tok(kbLight, "text-faint"), tok(light, "panel"))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(tok(kb, "text-faint"), tok(dark, "panel"))).toBeLessThan(ratio(tok(dark, "text-dim"), tok(dark, "panel")));
    expect(ratio(tok(kbLight, "text-faint"), tok(light, "panel"))).toBeLessThan(ratio(tok(light, "text-dim"), tok(light, "panel")));
  });

  /** `over` composited onto `under` at alpha `a`, as `bg-panel-2/20` paints on the panel. */
  const blend = (over: string, under: string, a: number) =>
    "#" + [1, 3, 5].map((i) => Math.round(parseInt(over.slice(i, i + 2), 16) * a + parseInt(under.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, "0")).join("");

  it("faint and the light up/down text also clear 4.5:1 on --bg and on the panel-2 tints under text (an open driver card, a lede strip)", () => {
    for (const [theme, kbBlock] of [[light, kbLight], [dark, kb]] as const) {
      const surfaces = { bg: tok(theme, "bg"), "panel-2/20": blend(tok(theme, "panel-2"), tok(theme, "panel"), 0.2), "panel-2/40": blend(tok(theme, "panel-2"), tok(theme, "panel"), 0.4) };
      const names = theme === light ? ["text-faint", "up", "down"] : ["text-faint"];
      for (const name of names) for (const [s, hex] of Object.entries(surfaces)) expect(ratio(tok(kbBlock, name), hex), `${name} on ${s}`).toBeGreaterThanOrEqual(4.5);
    }
    // The tints, as the components lay them under text.
    expect(fs.readFileSync(path.join(COMPONENTS, "CompaniesPanel.tsx"), "utf8")).toContain('<tr className="border-b border-border bg-panel-2/20 ');
    expect(fs.readFileSync(path.join(COMPONENTS, "ShelfPanel.tsx"), "utf8")).toContain("border-b border-border bg-panel-2/40 px-4 py-2");
  });

  it("writes text on a full panel-2 in dim, never faint (4.07:1 there in light mode)", () => {
    for (const f of fs.readdirSync(COMPONENTS).filter((x) => x.endsWith(".tsx"))) {
      const src = fs.readFileSync(path.join(COMPONENTS, f), "utf8");
      // One class string at a time: a full panel-2 (not a /40 tint, not hover:) with faint text on the same element.
      // A template's static text counts as one string; the quoted branches inside its ${…} are strings of their own.
      const quoted = src.match(/"[^"\n]*"/g) ?? [];
      const templates = (src.match(/`[^`\n]*`/g) ?? []).map((t) => t.replace(/\$\{[^}]*\}/g, " "));
      for (const cls of [...quoted, ...templates]) {
        if (/(^|[\s"`])bg-panel-2(?=[\s"`])/.test(cls)) expect(cls, f).not.toMatch(/(^|[\s"`])text-text-faint(?=[\s"`])/);
      }
    }
    const billboard = fs.readFileSync(path.join(COMPONENTS, "Silicon2Billboard.tsx"), "utf8");
    expect(billboard).toMatch(/<thead className="sticky top-0 z-\[1\] bg-panel-2">[\s\S]{0,200}<tr className="[^"]*text-text-dim">/);
  });

  /** OKLab ΔE ×100 under normal vision — the measure the global header chose the signal hues by. */
  const oklabDE = (a: string, b: string) => {
    const lab = (hex: string) => {
      const [r, g, bl] = [1, 3, 5].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      const [l, m, s2] = [
        0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl,
        0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl,
        0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl,
      ].map(Math.cbrt);
      return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s2, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s2, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s2];
    };
    const [x, y] = [lab(a), lab(b)];
    return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
  };

  it("draws faint marks in their own shade: ≥ 3:1 on the panel and ≥ 15 from dim, where lifted faint text is not", () => {
    for (const [theme, kbBlock] of [[light, kbLight], [dark, kb]] as const) {
      const mark = tok(kbBlock, "faint-mark");
      expect(ratio(mark, tok(theme, "panel"))).toBeGreaterThanOrEqual(3);
      expect(oklabDE(mark, tok(theme, "text-dim"))).toBeGreaterThanOrEqual(15);
    }
    // Why: lifted for text, light faint is 5.3 from dim.
    expect(oklabDE(tok(kbLight, "text-faint"), tok(light, "text-dim"))).toBeLessThan(6);
    // Elsewhere the mark is the global faint, as up-mark is up.
    expect(tok(dark, "faint-mark")).toBe(tok(dark, "text-faint"));
    expect(tok(light, "faint-mark")).toBe(tok(light, "text-faint"));
    expect(CSS).toContain("--color-faint-mark: var(--faint-mark);");
    // Every stroke, fill, border and swatch on the board takes it; faint TEXT (an SVG label's fill included) stays text-faint.
    for (const f of fs.readdirSync(COMPONENTS).filter((x) => x.endsWith(".tsx"))) {
      const src = fs.readFileSync(path.join(COMPONENTS, f), "utf8");
      expect(src, f).not.toMatch(/\b(?:stroke|bg|border|ring|outline)-text-faint\b|var\(--text-faint\)/);
      for (const m of src.matchAll(/<(\w+)\b[^>]*\bfill-text-faint\b/g)) expect(m[1], `${f}: fill-text-faint on a <${m[1]}>`).toBe("text");
      // Faint text at reduced opacity falls under 4.5:1 again.
      expect(src, f).not.toMatch(/text-text-faint\/\d/);
    }
    expect(MOVEMENT_TONE.flat).toMatchObject({ text: "text-text-dim", fill: "fill-faint-mark", swatch: "bg-faint-mark" });
    // On a full panel-2 the mark is under 3:1; the one faint mark that crosses one — a ShareBar's prior tick over its
    // track — is ringed in the panel, so every edge it shows sits on the panel.
    for (const [theme, kbBlock] of [[light, kbLight], [dark, kb]] as const) expect(ratio(tok(kbBlock, "faint-mark"), tok(theme, "panel-2"))).toBeLessThan(3);
    const bits = fs.readFileSync(path.join(COMPONENTS, "SignalBits.tsx"), "utf8");
    expect(bits).toContain('className={`relative block h-1.5 rounded-full bg-panel-2 ${className}`}');
    expect(bits).toContain("rounded-sm bg-faint-mark ring-1 ring-panel");
  });

  it("writes a brand chip's secondary text in dim on the chip's own fills, where faint falls under 4.5:1", () => {
    const chipTint = (theme: string) => blend(tok(theme, "text"), tok(theme, "panel"), 0.05);
    // The in-coverage chip's bg-text/[0.05] and the highlighted chip's full panel-2.
    expect(ratio(tok(kbLight, "text-faint"), chipTint(light))).toBeLessThan(4.5);
    expect(ratio(tok(kbLight, "text-faint"), tok(light, "panel-2"))).toBeLessThan(4.5);
    for (const theme of [light, dark]) {
      expect(ratio(tok(theme, "text-dim"), chipTint(theme))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(tok(theme, "text-dim"), tok(theme, "panel-2"))).toBeGreaterThanOrEqual(4.5);
    }
    const rows = fs.readFileSync(path.join(COMPONENTS, "UniverseRows.tsx"), "utf8");
    const chip = rows.slice(rows.indexOf("export function BrandChip"), rows.indexOf("\n}\n", rows.indexOf("export function BrandChip")));
    expect(chip).toContain('highlighted ? "border-accent-2 bg-panel-2" : inCoverage ? "border-text-dim/40 bg-text/[0.05]" : "border-border/60"');
    expect(chip).toContain('const sub = highlighted || inCoverage ? "text-text-dim" : "text-text-faint";');
    // Every secondary span reads `sub`: no faint class is written on the chip outside that one choice.
    expect(chip.replace('const sub = highlighted || inCoverage ? "text-text-dim" : "text-text-faint";', "")).not.toContain("text-text-faint");
  });

  it("leaves every other board's tokens as they were", () => {
    expect(tok(dark, "text-faint")).toBe("#5c5c5c");
    expect(tok(light, "text-faint")).toBe("#a58e84");
    expect(tok(light, "up")).toBe("#0f9d6b");
    expect(tok(light, "down")).toBe("#d6402f");
  });

  it("reaches the board and its portalled Reference drawer, and only they carry it", () => {
    const board = fs.readFileSync(path.join(COMPONENTS, "KBeautyBoard.tsx"), "utf8");
    const drawer = fs.readFileSync(path.join(COMPONENTS, "ReferenceDrawer.tsx"), "utf8");
    expect(board).toMatch(/<div data-board="kbeauty" className="flex h-full flex-col overflow-hidden">/);
    expect(drawer).toMatch(/<div data-board="kbeauty" className="fixed inset-0 z-50 flex justify-end">/);
    const others = fs.readdirSync(path.join(ROOT, "components")).filter((f) => f.endsWith(".tsx"));
    for (const f of others) expect(fs.readFileSync(path.join(ROOT, "components", f), "utf8"), f).not.toContain('data-board="kbeauty"');
  });

  it("draws movement marks in the mark shades, and writes movement in the text shades", () => {
    expect(MOVEMENT_TONE.up).toMatchObject({ text: "text-up", fill: "fill-up-mark", swatch: "bg-up-mark", tint: "bg-up-mark/[0.14]" });
    expect(MOVEMENT_TONE.down).toMatchObject({ text: "text-down", fill: "fill-down-mark", swatch: "bg-down-mark", tint: "bg-down-mark/[0.14]" });
    const arrows = fs.readFileSync(path.join(COMPONENTS, "RankArrows.tsx"), "utf8");
    expect(arrows).not.toMatch(/"var\(--(up|down)\)"/);
  });

  // The views that came after the shades (Exports' chapters, What each market buys, the market map, the board's 404).
  it("writes a mix cell's share and arrow in a shade that clears 4.5:1 on the cell's own tint, and its index in dim below the lean", () => {
    for (const [theme, kbBlock] of [[light, kbLight], [dark, kb]] as const) {
      const shade = { "text-text-faint": tok(kbBlock, "text-faint"), "text-text-dim": tok(theme, "text-dim"), "text-text": tok(theme, "text") };
      for (let i = 0.3; i <= 6; i += 0.005) {
        const a = mixTint(i);
        const under = blend(tok(theme, "text"), tok(theme, "panel"), a);
        expect(ratio(shade[mixSubTone(a)], under), `${i.toFixed(3)}×`).toBeGreaterThanOrEqual(4.5);
        // Under the lean the index itself is dim (bold text from it on).
        if (i < MIX_LEAN) expect(ratio(tok(theme, "text-dim"), under), `${i.toFixed(3)}× index`).toBeGreaterThanOrEqual(4.5);
      }
    }
    // Why faint stops at a clear cell: on a 0.05 tint light faint is already under 4.5:1.
    expect(ratio(tok(kbLight, "text-faint"), blend(tok(light, "text"), tok(light, "panel"), 0.05))).toBeLessThan(4.5);
    expect(MIX_DIM_MAX_TINT).toBe(0.14);
    const mix = fs.readFileSync(path.join(COMPONENTS, "ExportsMix.tsx"), "utf8");
    const cell = mix.slice(mix.indexOf("function Cell("));
    expect(cell).toContain("const sub = mixSubTone(a);");
    expect(cell).not.toContain("text-text-faint");
    // The tint is the text colour at rising opacity: darker in light, lighter in dark. The legend holds in both.
    expect(mix).toContain("A stronger tint = leans further into the category; clear = at or below the world’s mix.");
    expect(mix).not.toMatch(/Darker =|Lighter =/);
  });

  it("writes an Exports chapter's question in dim on its panel-2/60 header, and draws the market map's trails in dim, a series shade", () => {
    const p2 = blend(tok(light, "panel-2"), tok(light, "panel"), 0.6);
    expect(ratio(tok(kbLight, "text-faint"), p2)).toBeLessThan(4.5);
    expect(ratio(tok(light, "text-dim"), p2)).toBeGreaterThanOrEqual(4.5);
    const panel = fs.readFileSync(path.join(COMPONENTS, "ExportsPanel.tsx"), "utf8");
    expect(panel).toMatch(/bg-panel-2\/60 px-4 pb-1\.5 pt-3">[\s\S]{0,300}<p className="text-label text-text-dim">\{question\}<\/p>/);
    // Main's Exports audit (8289929) draws the trails a data series carries in dim at 0.9, as Share of imports draws its
    // grey origins: no faint shade, text or mark, on either. Dim at 0.9 holds 3:1 on the panel in both themes.
    const map = fs.readFileSync(path.join(COMPONENTS, "ExportsMarketMap.tsx"), "utf8");
    expect(map).toContain('className={strong ? "stroke-text" : "stroke-text-dim"} strokeOpacity={strong ? 0.8 : 0.9}');
    expect(map).toContain('className={strong ? "fill-text" : "fill-text-dim"} fillOpacity={strong ? 0.8 : 0.9}');
    for (const theme of [light, dark]) expect(ratio(blend(tok(theme, "text-dim"), tok(theme, "panel"), 0.9), tok(theme, "panel"))).toBeGreaterThanOrEqual(3);
    const shares = fs.readFileSync(path.join(COMPONENTS, "ImportSharePanel.tsx"), "utf8");
    // Its axis and year labels are text, in faint; no line, dot or swatch is.
    expect(shares).not.toMatch(/stroke-(text-faint|faint-mark)\b|fill-faint-mark\b/);
  });

  it("never draws SVG text at reduced opacity: a calendar-year label fades with its line no more", () => {
    /**
     * Each JSX opening tag `<name …>`, read to its closing ">" outside braces and quotes: a `[^>]*` stopped at the
     * first ">", an arrow's "=>" inside an attribute, and missed every attribute after it.
     */
    const openingTags = (src: string, name: string) =>
      [...src.matchAll(new RegExp(`<${name}\\b`, "g"))].map((m) => {
        let depth = 0;
        let quote: string | null = null;
        let i = m.index! + m[0].length;
        for (; i < src.length; i++) {
          const c = src[i];
          if (quote) {
            if (c === quote && src[i - 1] !== "\\") quote = null;
          } else if (c === '"' || c === "'" || c === "`") quote = c;
          else if (c === "{") depth++;
          else if (c === "}") depth--;
          else if (c === ">" && depth === 0) break;
        }
        return { at: m.index!, end: i + 1, tag: src.slice(m.index!, i + 1) };
      });
    const FADED = /\b(?:fillOpacity|opacity)=|\bopacity-\d|opacity:/;
    // The scanner reads past an arrow inside an attribute.
    expect(openingTags('<text x={xs.map((v) => v + 1)[0]} opacity={0.5}>', "text")[0].tag).toMatch(FADED);
    for (const f of fs.readdirSync(COMPONENTS).filter((x) => x.endsWith(".tsx"))) {
      const src = fs.readFileSync(path.join(COMPONENTS, f), "utf8");
      for (const t of openingTags(src, "text")) expect(t.tag, f).not.toMatch(FADED);
      // Nor through a faded group around it.
      for (const g of openingTags(src, "g").filter((x) => FADED.test(x.tag) && !x.tag.endsWith("/>"))) {
        let depth = 1;
        let i = g.end;
        const tags = /<g\b|<\/g>/g;
        tags.lastIndex = i;
        for (let m = tags.exec(src); m && depth > 0; m = tags.exec(src)) {
          depth += m[0] === "</g>" ? -1 : 1;
          i = m.index;
        }
        expect(src.slice(g.end, i), `${f}: a faded <g> holds <text>`).not.toMatch(/<text\b/);
      }
    }
  });

  it("gives the board's 404 the board's shades", () => {
    expect(fs.readFileSync(path.join(COMPONENTS, "KBeautyNotFound.tsx"), "utf8")).toMatch(/<main data-board="kbeauty" className="[^"]*bg-bg[^"]*">/);
  });
});
