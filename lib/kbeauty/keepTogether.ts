import { Fragment, cloneElement, createElement, isValidElement, type Key, type ReactElement, type ReactNode } from "react";

/**
 * Display text held together where a line break would strand a mark or split
 * one unit — the line breaks the 320/390/1440 audits of the Amazon-derived
 * prose kept finding one string at a time ("· 31–50" or "— On Amazon" starting
 * a line, "21" / "Oct", "K-" / "brands", "002790.KS." alone on the last line).
 * One set of rules, applied where the prose is rendered, not in its sources:
 *
 *  1. A space before "—", "–" or "·" becomes a no-break space, so the mark
 *     ends a line and never begins one; the break falls after it.
 *  2. A date is one unit: day and month ("8 Oct", "21 Oct 2026"), month and
 *     year ("October 2024", "Aug 2025"), a half-year or quarter and its year
 *     ("H1 2025"); and it is held to the word before it, so it never sits alone
 *     on a line: "turnover of 8 Oct.", "to 22 Oct", "from Jul 2020.", "in
 *     October 2024.", "vs H1 2025", "in 2Q26", "through 2026-09-29". A year
 *     alone is not a date here ("in 2025, may rise").
 *  3. "top 100" takes a no-break space, as the Overview's Shelf tile held it by
 *     hand ("100" sat alone at 320).
 *  4. A ticker is held to the word before it: "for 002790.KS", "via CJ Corp
 *     001040.KS".
 *  5. "≥" or "≤" is held to its number where a space stands between them ("≥12"
 *     has no break opportunity to begin with: UAX #14 never breaks a symbol
 *     from the digits after it).
 *  6. A pair "a → b" is one unit, as the board's hand-held pairs are: "#62 →" /
 *     "#76." left the second figure alone on the owner card's last line.
 *  7. A bare "%" is held to the word before it, so it never begins a line ("…per
 *     press), % and price undisclosed").
 *  8. A count of reads, ranks or days is one unit, its ratio whole: "24 of 30
 *     reads", "95 of 100 ranks" (Shelf · Track record's row lines broke "on 24
 *     of 30" / "reads", then "on 24" / "of 30 reads", at 320); the break falls
 *     before the count ("on" / "24 of 30 reads").
 *  9. A bare count is held to its unit, "reads" or "days": "15 reads", "30 reads
 *     in the 30 days" (at 320 the Track record's tile and heading broke "in the
 *     30" / "days"); and "last" to its count, as "top" is (rule 3): "within the
 *     last 7 reads" is one unit (at 1024 the Track record's spiker rows left
 *     "reads" alone on a line under "… within the last 7").
 * 10. A rank "#n" is held to the word that names it: "median #5", "latest
 *     #12", "track record #6" (at 1024 "#5" sat alone under "… · median").
 *
 * Every rule swaps one space for one no-break space (U+00A0) and never a word or
 * any other character: the wording stays exactly as written, and so does every
 * test that pins a source string; only where a line may break moves. In-page
 * search and copy read U+00A0 as a space. That is also why the rules can read
 * across text nodes (see `keepTogetherIn`): the output is the input, position
 * for position.
 *
 * Some units break at a hyphen or a dash, which no space can hold: "K-brand(s)",
 * "top-10" (and any "top-N": Chrome breaks "top-" / "30" as it does "top-" /
 * "10"), an ISO date ("2026-09-" / "29" in a narrow History cell), and a date
 * range with no spaces, "22 Sep–7 Oct", "8–14 Oct", "Jan–Jul 2025". In a rendered tree (`keepTogetherIn`) each is wrapped in a
 * `whitespace-nowrap` span, its characters untouched — the ASCII hyphen stays, so
 * search, copy and screen readers read it as written. (A non-breaking hyphen,
 * U+2011, held it once; Chrome's find-in-page and a copied string then no longer
 * matched "K-brand".)
 *
 * A no-break space does not hold a word to an atomic inline that follows it (a
 * `<button>` ticker breaks away from "via CJ Corp " in Chrome): there the two
 * share a `whitespace-nowrap` span at the render point.
 */

const NBSP = "\u00a0";

const MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
/** The space inside a date, before or after rule 2 has held it. */
const SP = "[ \u00a0]";

/** A ticker as the board prints one: a Korean (or any numeric) exchange code, "002790.KS"; or the map's one US ticker, EL (universe.test pins that it is the only letter ticker). */
export const LETTER_TICKERS = ["EL"] as const;
const TICKER = `(?:\\d{4,6}\\.[A-Z]{1,3}|${LETTER_TICKERS.join("|")})\\b`;

/** Each rule: a pattern whose group 1 is kept and whose next character (a space) is replaced. */
const RULES: readonly [RegExp, string][] = [
  // 1. "x —", "x –", "x ·": the space before the mark (after a visible character, so a flex item's leading space is left alone).
  [/(\S) (?=[—–·])/g, NBSP],
  // 2. "8 Oct", then "Oct 2026" (so "21 Oct 2026" is one unit); an ISO date to the word before it.
  [new RegExp(`(\\b\\d{1,2}) (?=${MONTH}\\b)`, "g"), NBSP],
  [new RegExp(`(\\b${MONTH}) (?=\\d{4}\\b)`, "g"), NBSP],
  [/(\S) (?=\d{4}-\d{2}(?:-\d{2})?\b)/g, NBSP],
  //    A date, or a range of dates, to the word before it: "of 8 Oct", "over 22 Sep–7 Oct", "and 15–21 Oct", "from Jul 2020",
  //    "or Jan–Jul 2025". After a letter only: a mark ("· 21 Oct", "– 5 Oct"), a bracket or a comma keeps its break.
  [new RegExp(`(\\p{L}) (?=\\d{1,2}(?:–\\d{1,2})?${SP}${MONTH}\\b)`, "gu"), NBSP],
  [new RegExp(`(\\p{L}) (?=${MONTH}(?:–${MONTH})?${SP}\\d{4}\\b)`, "gu"), NBSP],
  //    A half-year or a quarter is a date too: "H1 2025" one unit, and it or "2Q26" held to the word before it ("vs H1 2025",
  //    "in 2Q26).").
  [/(\b[HQ][1-4]) (?=\d{4}\b)/g, NBSP],
  [new RegExp(`(\\p{L}) (?=(?:[HQ][1-4]${SP}\\d{4}|[1-4]Q(?:\\d{4}|\\d{2})|[12]H(?:\\d{4}|\\d{2}))\\b)`, "gu"), NBSP],
  // 3. "top 100".
  [/(\b[Tt]op) (?=\d)/g, NBSP],
  // 4. "for 002790.KS", "(… 002790.KS)".
  [new RegExp(`(\\S) (?=\\(?${TICKER})`, "g"), NBSP],
  // 5. "≥ 12".
  [/([≥≤]) (?=[\d.])/g, NBSP],
  // 6. "#62 → #76".
  [/(\S) (?=→)/g, NBSP],
  [/(→) (?=\S)/g, NBSP],
  // 7. "press), % and".
  [/(\S) (?=%)/g, NBSP],
  // 8. "24 of 30 reads", "95 of 100 ranks": "of" to its count, the count to its unit, then the count before "of" to the rest.
  [/(\bof) (?=\d[\d,]* (?:reads?|ranks?|days?)\b)/g, NBSP],
  [/(\bof\u00a0\d[\d,]*) (?=(?:reads?|ranks?|days?)\b)/g, NBSP],
  [/(\b\d[\d,]*) (?=of\u00a0\d[\d,]*\u00a0(?:reads?|ranks?|days?)\b)/g, NBSP],
  // 9. "last 7 reads", "15 reads", "in the 30 days": a bare count to "reads" or "days" (a ratio's count is rule 8's, already
  //    held); "last" to its count.
  [/(\b\d[\d,]*) (?=(?:reads?|days?)\b)/g, NBSP],
  [/(\b[Ll]ast) (?=\d)/g, NBSP],
  // 10. "median #5", "latest #12", "record #6": a rank to the word before it.
  [/(\p{L}) (?=#\d)/gu, NBSP],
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

/**
 * The units a break inside would split and no space can hold, as `keepTogether` leaves them (a date's spaces already
 * no-break): "K-brand(s)", "top-N", "track-record", an ISO date ("2026-09-29", "2024-10"), a range of days or months, "22 Sep–7 Oct",
 * "8–14 Oct", "Jan–Jul 2025".
 */
const UNIT = new RegExp(
  [
    "\\bK-brands?\\b",
    "\\b[Tt]op-\\d+\\b",
    // Shelf · Track record's "track-record top 10", "track-record order": "track-" / "record" split at 390.
    "\\b[Tt]rack-record\\b",
    "\\b\\d{4}-\\d{2}(?:-\\d{2})?\\b",
    `\\b\\d{1,2}(?:${NBSP}${MONTH})?–\\d{1,2}${NBSP}${MONTH}\\b(?:${NBSP}\\d{4}\\b)?`,
    `\\b${MONTH}–${MONTH}${NBSP}\\d{4}\\b`,
  ].join("|"),
  "g",
);

/** Held text with each unit in a no-wrap span; the text itself, character for character, either way. */
function withUnits(text: string, key: Key | undefined): ReactNode {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(UNIT)) {
    if (m.index > at) parts.push(text.slice(at, m.index));
    parts.push(createElement("span", { className: "whitespace-nowrap" }, m[0]));
    at = m.index + m[0].length;
  }
  if (parts.length === 0) return text;
  if (at < text.length) parts.push(text.slice(at));
  return createElement(Fragment, key == null ? null : { key }, ...parts);
}

/** A line edge: text inside a block does not run on with the text outside it. */
const EDGE = "\n";
/** A component's own text, which the walk does not see: something visible, never a space. */
const OPAQUE = "\ufffc";

/** Elements whose text is not prose to hold (or not text at all). */
const SKIP = new Set(["code", "pre", "script", "style", "textarea", "svg", "select", "option"]);
/** Block-level elements: their text starts and ends a line of its own. */
const BLOCK_TAGS = new Set(["p", "div", "li", "ul", "ol", "dl", "dt", "dd", "section", "article", "header", "footer", "table", "thead", "tbody", "tr", "td", "th", "caption", "h1", "h2", "h3", "h4", "h5", "h6", "br", "aside", "nav", "figure", "figcaption"]);
const BLOCK_CLASS = /(?:^|\s)(?:[a-z0-9-]+:)*(?:block|flex|grid|table|inline-flex|inline-grid|inline-block)(?:\s|$)/;
/** Text a screen reader reads and no line ever wraps: left as written, and out of the flow its neighbours read. */
const SR_ONLY = /(?:^|\s)sr-only(?:\s|$)/;
/** An element that never wraps its text already: no unit inside it needs a span of its own. */
const NOWRAP_CLASS = /(?:^|\s)(?:whitespace-nowrap|truncate)(?:\s|$)/;

type Props = { children?: ReactNode; className?: unknown };

const classOf = (el: ReactElement): string => {
  const cls = typeof el.type === "string" ? (el.props as Props).className : undefined;
  return typeof cls === "string" ? cls : "";
};
const isSrOnly = (el: ReactElement): boolean => SR_ONLY.test(classOf(el));
const isWalked = (el: ReactElement): boolean => el.type === Fragment || (typeof el.type === "string" && !SKIP.has(el.type) && !isSrOnly(el));
function isBlock(el: ReactElement): boolean {
  if (typeof el.type !== "string") return false;
  return BLOCK_TAGS.has(el.type) || BLOCK_CLASS.test(classOf(el));
}

/** The text a node renders, as the walk can see it: a component is OPAQUE (inline, never a space), a block is fenced by line edges. */
function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) {
    if (isSrOnly(node)) return "";
    if (!isWalked(node)) return OPAQUE;
    const inner = textOf((node.props as Props).children);
    return isBlock(node) ? EDGE + inner + EDGE : inner;
  }
  return OPAQUE;
}

/** `nowrap`: an ancestor already keeps its text on one line. `key`: the slot's, where the node sits in an array. */
function walk(node: ReactNode, before: string, after: string, nowrap: boolean, key?: Key): ReactNode {
  if (typeof node === "string") {
    const held = keepTogether(node, before, after);
    return nowrap ? held : withUnits(held, key);
  }
  if (Array.isArray(node)) return walkList(node, before, after, nowrap, true);
  if (isValidElement(node) && (isWalked(node) || typeof node.type !== "string")) {
    const children = (node.props as Props).children;
    if (children == null || typeof children === "boolean") return node;
    // A block's text starts and ends its own lines: nothing outside it is context. Nor is it for a component's children
    // ("<CompanyName>…</CompanyName>", a Fold's body), which it places where the walk cannot see; its own output is not walked.
    const [b, a] = isBlock(node) || !isWalked(node) ? [EDGE, EDGE] : [before, after];
    const nw = nowrap || NOWRAP_CLASS.test(classOf(node));
    if (!Array.isArray(children)) {
      const next = walk(children, b, a, nw);
      return next === children ? node : cloneElement(node, undefined, next);
    }
    // Positional children, as JSX passes them: a unit's fragment needs no key there. A one-child array (a mapped list of
    // one, keyed) stays an array, and its slot is keyed.
    const next = walkList(children, b, a, nw, children.length === 1);
    if (next.every((c, i) => c === children[i])) return node;
    return next.length === 1 ? cloneElement(node, undefined, next) : cloneElement(node, undefined, ...next);
  }
  return node;
}

/**
 * Each child in place — same positions, same keys, so React reconciles the list exactly as before — with its neighbours'
 * text as context. `keyed`: the list is a real array, so a text that becomes a fragment (a unit's span) takes a key of its
 * slot's own.
 */
function walkList(list: readonly ReactNode[], before: string, after: string, nowrap: boolean, keyed: boolean): ReactNode[] {
  const texts = list.map(textOf);
  const afters: string[] = new Array(list.length);
  let a = after;
  for (let i = list.length - 1; i >= 0; i--) {
    afters[i] = a;
    a = (texts[i] + a).slice(0, CONTEXT);
  }
  let b = before;
  return list.map((c, i) => {
    const out = walk(c, b, afters[i], nowrap, keyed ? `kt:${i}` : undefined);
    b = (b + texts[i]).slice(-CONTEXT);
    return out;
  });
}

/**
 * Every text in a rendered tree with its breaks held, down through DOM
 * elements, fragments and the children passed to a component; what a
 * component renders from its other props is its own render point (wrap it
 * there). Each text reads its neighbours' for context, so "for " and a ticker
 * in the next text node hold together as one string would. A unit no space can
 * hold ("K-brand", "top-10", "22 Sep–7 Oct") is set in a no-wrap span, unless an
 * ancestor already keeps its text on one line. Text marked `sr-only` is left as
 * written: it never wraps on screen. A plain string goes in as well, and comes
 * out as a string, or as a fragment where it holds a unit.
 */
export function keepTogetherIn(node: ReactNode): ReactNode {
  return walk(node, EDGE, EDGE, false);
}

/** `keepTogetherIn` as a wrapper: `<KeepTogether>…prose…</KeepTogether>`. */
export function KeepTogether({ children }: { children?: ReactNode }): ReactNode {
  return keepTogetherIn(children);
}
