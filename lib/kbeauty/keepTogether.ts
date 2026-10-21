import { Fragment, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

/**
 * Display text held together where a line break would strand a mark or split
 * one unit — the line breaks the 320/390/1440 audits of the Amazon-derived
 * prose kept finding one string at a time ("· 31–50" or "— On Amazon" starting
 * a line, "21" / "Oct", "K-" / "brands", "002790.KS." alone on the last line).
 * One set of rules, applied where the prose is rendered, not in its sources:
 *
 *  1. A space before "—", "–" or "·" becomes a no-break space, so the mark
 *     ends a line and never begins one; the break falls after it.
 *  2. A date is one unit: day and month ("8 Oct", "21 Oct 2026") and month and
 *     year ("October 2024", "Aug 2025"); an ISO date is held to the word
 *     before it ("through 2026-09-29", "taken private 2024-10").
 *  3. "top-10" and "K-brand(s)" take a non-breaking hyphen (U+2011): neither
 *     "top-" nor "K-" ends a line; "top 100" a no-break space, as the
 *     Overview's Shelf tile held it by hand ("100" sat alone at 320).
 *  4. A ticker is held to the word before it: "for 002790.KS", "via CJ Corp
 *     001040.KS".
 *  5. "≥" or "≤" is held to its number where a space stands between them ("≥12"
 *     has no break opportunity to begin with: UAX #14 never breaks a symbol
 *     from the digits after it).
 *  6. A pair "a → b" is one unit, as the board's hand-held pairs are: "#62 →" /
 *     "#76." left the second figure alone on the owner card's last line.
 *
 * Every rule swaps one character for one no-break character — a space for
 * U+00A0, a hyphen for U+2011 — and never a word: the wording stays exactly as
 * written, and so does every test that pins a source string; only where a line
 * may break moves. That is also why the rules can read across text nodes (see
 * `keepTogetherIn`): the output is the input, position for position.
 *
 * A no-break space does not hold a word to an atomic inline that follows it (a
 * `<button>` ticker breaks away from "via CJ Corp " in Chrome): there the two
 * share a `whitespace-nowrap` span at the render point.
 */

const NBSP = " ";
const NBHY = "‑";

const MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";

/** A ticker as the board prints one: a Korean (or any numeric) exchange code, "002790.KS"; or the map's one US ticker, EL (universe.test pins that it is the only letter ticker). */
export const LETTER_TICKERS = ["EL"] as const;
const TICKER = `(?:\\d{4,6}\\.[A-Z]{1,3}|${LETTER_TICKERS.join("|")})\\b`;

/** Each rule: a pattern whose group 1 is kept and whose next character (a space or a hyphen) is replaced. */
const RULES: readonly [RegExp, string][] = [
  // 1. "x —", "x –", "x ·": the space before the mark (after a visible character, so a flex item's leading space is left alone).
  [/(\S) (?=[—–·])/g, NBSP],
  // 2. "8 Oct", then "Oct 2026" (so "21 Oct 2026" is one unit).
  [new RegExp(`(\\b\\d{1,2}) (?=${MONTH}\\b)`, "g"), NBSP],
  [new RegExp(`(\\b${MONTH}) (?=\\d{4}\\b)`, "g"), NBSP],
  [/(\S) (?=\d{4}-\d{2}(?:-\d{2})?\b)/g, NBSP],
  // 3. "top-10", "top 100", "K-brand", "K-brands".
  [/(\b[Tt]op)-(?=\d)/g, NBHY],
  [/(\b[Tt]op) (?=\d)/g, NBSP],
  [/(\bK)-(?=brands?\b)/g, NBHY],
  // 4. "for 002790.KS", "(… 002790.KS)".
  [new RegExp(`(\\S) (?=\\(?${TICKER})`, "g"), NBSP],
  // 5. "≥ 12".
  [/([≥≤]) (?=[\d.])/g, NBSP],
  // 6. "#62 → #76".
  [/(\S) (?=→)/g, NBSP],
  [/(→) (?=\S)/g, NBSP],
];

function hold(s: string): string {
  return RULES.reduce((out, [re, ch]) => out.replace(re, (_, keep: string) => keep + ch), s);
}

/** How much text on either side the rules can need: the longest left or right context ("September " / " 002790.KS"). */
const CONTEXT = 24;

/**
 * `text` with its breaks held (the rules above). `before` and `after` are the
 * text that renders next to it — a sibling's, in another text node — read for
 * context only: "via CJ Corp " before "001040.KS" holds the space it ends with.
 */
export function keepTogether(text: string, before = "", after = ""): string {
  const b = before.slice(-CONTEXT);
  const held = hold(b + text + after.slice(0, CONTEXT));
  return held.slice(b.length, b.length + text.length);
}

/* ── in a rendered tree ───────────────────────────────────────────── */

/** A line edge: text inside a block does not run on with the text outside it. */
const EDGE = "\n";
/** A component's own text, which the walk does not see: something visible, never a space. */
const OPAQUE = "￼";

/** Elements whose text is not prose to hold (or not text at all). */
const SKIP = new Set(["code", "pre", "script", "style", "textarea", "svg", "select", "option"]);
/** Block-level elements: their text starts and ends a line of its own. */
const BLOCK_TAGS = new Set(["p", "div", "li", "ul", "ol", "dl", "dt", "dd", "section", "article", "header", "footer", "table", "thead", "tbody", "tr", "td", "th", "caption", "h1", "h2", "h3", "h4", "h5", "h6", "br", "aside", "nav", "figure", "figcaption"]);
const BLOCK_CLASS = /(?:^|\s)(?:[a-z0-9-]+:)*(?:block|flex|grid|table|inline-flex|inline-grid|inline-block)(?:\s|$)/;

type Props = { children?: ReactNode; className?: unknown };

const isWalked = (el: ReactElement): boolean => el.type === Fragment || (typeof el.type === "string" && !SKIP.has(el.type));
function isBlock(el: ReactElement): boolean {
  if (typeof el.type !== "string") return false;
  if (BLOCK_TAGS.has(el.type)) return true;
  const cls = (el.props as Props).className;
  return typeof cls === "string" && BLOCK_CLASS.test(cls);
}

/** The text a node renders, as the walk can see it: a component is OPAQUE (inline, never a space), a block is fenced by line edges. */
function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) {
    if (!isWalked(node)) return OPAQUE;
    const inner = textOf((node.props as Props).children);
    return isBlock(node) ? EDGE + inner + EDGE : inner;
  }
  return OPAQUE;
}

function walk(node: ReactNode, before: string, after: string): ReactNode {
  if (typeof node === "string") return keepTogether(node, before, after);
  if (Array.isArray(node)) return walkList(node, before, after);
  if (isValidElement(node) && (isWalked(node) || typeof node.type !== "string")) {
    const children = (node.props as Props).children;
    if (children == null || typeof children === "boolean") return node;
    // A block's text starts and ends its own lines: nothing outside it is context. Nor is it for a component's children
    // ("<CompanyName>…</CompanyName>", a Fold's body), which it places where the walk cannot see; its own output is not walked.
    const [b, a] = isBlock(node) || !isWalked(node) ? [EDGE, EDGE] : [before, after];
    if (!Array.isArray(children)) {
      const next = walk(children, b, a);
      return next === children ? node : cloneElement(node, undefined, next);
    }
    const next = walkList(children, b, a);
    if (next.every((c, i) => c === children[i])) return node;
    // Positional children, as JSX passes them, so React checks no key it did not check before; a one-child array (a mapped
    // list of one, keyed) stays an array.
    return next.length === 1 ? cloneElement(node, undefined, next) : cloneElement(node, undefined, ...next);
  }
  return node;
}

/** Each child in place — same positions, same keys, so React reconciles the list exactly as before — with its neighbours' text as context. */
function walkList(list: readonly ReactNode[], before: string, after: string): ReactNode[] {
  const texts = list.map(textOf);
  const afters: string[] = new Array(list.length);
  let a = after;
  for (let i = list.length - 1; i >= 0; i--) {
    afters[i] = a;
    a = (texts[i] + a).slice(0, CONTEXT);
  }
  let b = before;
  return list.map((c, i) => {
    const out = walk(c, b, afters[i]);
    b = (b + texts[i]).slice(-CONTEXT);
    return out;
  });
}

/**
 * Every text in a rendered tree with its breaks held, down through DOM
 * elements, fragments and the children passed to a component; what a
 * component renders from its other props is its own render point (wrap it
 * there). Each text reads its neighbours' for context, so "for " and a ticker
 * in the next text node hold together as one string would.
 */
export function keepTogetherIn(node: ReactNode): ReactNode {
  return walk(node, EDGE, EDGE);
}

/** `keepTogetherIn` as a wrapper: `<KeepTogether>…prose…</KeepTogether>`. */
export function KeepTogether({ children }: { children?: ReactNode }): ReactNode {
  return keepTogetherIn(children);
}
