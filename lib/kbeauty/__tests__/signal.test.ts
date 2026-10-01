import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { EXPRESSION_CHIP, MOVEMENT_TONE, isTradable, markTone, moveText, movementText, railShadow, READ_COVERAGE_WARN, TICKER_CHIP, UNREAD_HATCH } from "../signal";
import { FLAT_YOY } from "../trade";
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
    expect(railShadow("unresolved")).toContain("--caution-mark");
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
 * The equity index draws four sub-baskets as SMALL MULTIPLES in the neutral
 * colour, not as four hues: the hue space beside green and red holds blue and
 * amber, and both already mean something. A signal-coloured stroke on a line
 * there would claim the line is a move, a buy or a warning.
 */
describe("the equity index panel", () => {
  const src = fs.readFileSync(path.join(COMPONENTS, "EquityIndexPanel.tsx"), "utf8");

  it("draws its lines and benchmarks without a signal hue", () => {
    expect(src).not.toMatch(/(stroke|fill)-(up|down|tradable|caution)\b/);
    expect(src).toMatch(/stroke-text-faint/); // the grey benchmark
    expect(src).toMatch(/strokeDasharray/); // … dashed
  });

  it("colours returns only through moveText, so the flat rule holds everywhere", () => {
    expect(src).not.toMatch(/["'`\s]text-(up|down)\b/);
    expect(src).toMatch(/moveText\(/);
  });

  it("chips its member tickers with the shared ticker chip", () => {
    expect(src).toMatch(/TICKER_CHIP/);
    expect(src).not.toMatch(/const TICKER_CHIP\b/);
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
    expect(src).toMatch(/stroke-text-faint[^>]*strokeDasharray/); // its index, dashed grey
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

  it("decides caution in the view module, so the rules are tested", () => {
    for (const k of ["caution: true", "caution: false"]) expect(view).toContain(k);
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
    expect(src).toMatch(/stroke-text-faint"[^>]*strokeDasharray/); // the indices, dashed and dotted grey
  });

  it("wears amber only where a module flagged the read, never from a sign", () => {
    expect(src).not.toMatch(/text-caution[^}\n]*(?:< 0|> 0|<= 0|>= 0)/);
    expect(src).toMatch(/c\.caution \? "text-caution"/);
    expect(src).toMatch(/l\.caution \? "text-caution"/);
    for (const k of ["caution: true", "caution: false"]) expect(derive + text).toContain(k);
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
