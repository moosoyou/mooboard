import type {
  CompanyHistoryFold,
  HistoryEventFold,
  HistoryLineFold,
  HistoryPointFold,
  HistoryPointState,
  HistoryReason,
  HistoryViewFold,
} from "./companyHistoryFold";
import type { PointFlag } from "./companyHistory/types";
import { SMALL_LINE_KRW_MN_PER_MONTH } from "./companyRules";
import { krwMn, regionsPhrase, usdMn } from "./companiesView";
import { formatPct, formatPp } from "./tradeFormat";
import { monthLabel } from "./tradePeriods";

/**
 * What the Companies › 10-year view card says, cell by cell — pure and
 * client-safe, pinned by lib/kbeauty/__tests__/companyHistoryView.test.ts.
 * The arithmetic is the fold's (companyHistoryFold.ts, served by
 * /api/kbeauty/company-history); this module only decides what is drawn
 * where, and in which words. It imports TYPES from the fold and nothing else
 * of it: the fold's module pulls the Companies records into a bundle.
 *
 * THE CHART'S RULES (judged spec, Release 3 'display'):
 *  · the company is a solid line, its market a dashed one, on one % axis;
 *  · a quarter that is not like-for-like is a GAP in both lines — never
 *    joined across, never a hollow point — and gets a small amber tick on the
 *    zero line; the company's as-filed rate there is in the table only, so a
 *    perimeter spike can never set the scale;
 *  · a held point (a conflict between two prints, a suspect derived quarter,
 *    a quarter mixing two allocations) is an amber dot instead of the tick;
 *  · a quarter withheld only because its year-earlier figure is under the
 *    small-base bar is a gap too, but its tick is NEUTRAL: a small base is
 *    not a break, and the board never draws one amber (the Exports grid's
 *    "small base", the breadth matrix's empty ring);
 *  · a quarter whose export months were not all read is hatched in amber;
 *  · declared events are neutral lettered markers under the axis;
 *  · the y-domain is read off like-for-like points only, clipped at ±150%,
 *    with a labelled arrow at the edge for anything beyond.
 */

export type HistoryMeasure = "quarter" | "trailing";

export const MEASURES: readonly { id: HistoryMeasure; label: string; title: string }[] = [
  { id: "quarter", label: "Single quarter", title: "Each quarter against the same quarter a year earlier" },
  { id: "trailing", label: "Trailing 4 quarters", title: "The four quarters to each quarter against the four before — reads through seasonality and re-allocations inside a year" },
];

/** The y-axis is clipped here: a rate beyond it is drawn at the edge with its number. */
export const Y_CLIP = 1.5;

// ─── Quarters ───────────────────────────────────────────────────────────────

const Q_RE = /^(\d{4})-Q([1-4])$/;
const H_RE = /^(\d{4})-H1$/;

export function qIndex(q: string): number {
  const m = Q_RE.exec(q);
  if (!m) throw new Error(`not a quarter: ${q}`);
  return Number(m[1]) * 4 + Number(m[2]) - 1;
}

export function qAt(i: number): string {
  return `${Math.floor(i / 4)}-Q${(i % 4) + 1}`;
}

/** "2026-Q2" → "2Q26"; "2023-H1" → "H1 2023". */
export function qLabel(k: string): string {
  const h = H_RE.exec(k);
  if (h) return `H1 ${h[1]}`;
  const m = Q_RE.exec(k);
  return m ? `${m[2]}Q${m[1].slice(2)}` : k;
}

// ─── Formatting ─────────────────────────────────────────────────────────────

export const pct = formatPct;
export const pp = (x: number | null | undefined) => formatPp(x);
export { krwMn, usdMn };

/** "₩60.3bn" — a company figure as filed, in billions (one decimal), or "—". */
export function krwBn(mn: number | null | undefined): string {
  if (mn == null || !Number.isFinite(mn)) return "—";
  const sign = mn < 0 ? "−" : "";
  return `${sign}₩${(Math.abs(mn) / 1000).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}bn`;
}

/** KIND's viewer for one disclosure, by its receipt number — the address the declared records use for KIND copies. */
const KIND_VIEWER = "https://kind.krx.co.kr/common/disclsviewer.do?method=search&acptno=";

/**
 * A source string ("H1 2026 report [cur], note 4 — https://…") split into its
 * words and its link. A source cited only by its KIND receipt number ("KIND
 * acptno 20250814001979 (H1 2025 report …)") links that receipt in KIND's
 * viewer, so no declared break is left without a way to its filing. A source
 * citing several filings keeps each one's name in its words and lists every
 * link (`links`); `href` is the first, for cells with room for one.
 */
export function sourceParts(source: string | undefined): { text: string; href: string | null; links: { label: string; href: string }[] } {
  if (!source) return { text: "", href: null, links: [] };
  const urls = (source.match(/https?:\/\/\S+/g) ?? []).map((u) => u.replace(/[),.;]+$/, ""));
  const kind = urls.length ? null : /\bKIND acptno (\d{14})\b/.exec(source);
  const href = urls[0] ?? (kind ? `${KIND_VIEWER}${kind[1]}` : null);
  const links = urls.map((u) => ({ label: docName(u), href: u }));
  // One link: the words stand alone and the link carries the filing. Several:
  // each address becomes its document's name in place ("DART 2018-08-14 note 4
  // [prior column]; DART 2017-08-14 note 4 [prior column]"), so the words never
  // lose what they refer to.
  const text = (
    urls.length > 1
      ? source.replace(/\s*[—–]\s*(https?:\/\/\S+)/g, " — $1").replace(/https?:\/\/\S+?(?=[),.;]*(?:\s|$))/g, (u) => docName(u))
      : source.replace(/\s*[—–-]\s*https?:\/\/\S+/g, "").replace(/https?:\/\/\S+/g, "")
  )
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/[;,]+$/, "")
    .trim();
  return { text: text || (href ? new URL(href).hostname.replace(/^www\./, "") : ""), href, links };
}

/**
 * A cited document's short name, read off its address: "DART 2018-08-14" and
 * "KIND 2020-04-29" by receipt date; an Amorepacific deck by the quarter in its
 * file name ("IR deck 1Q 2017") — its folder date is when the file was posted,
 * which for the 2017 decks is 2019; "IR deck" alone when neither is readable.
 */
export function docName(url: string): string {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "source";
  }
  const host = u.hostname.replace(/^www\./, "");
  const receipt = /(?:rcpNo|acptno)=(\d{4})(\d{2})(\d{2})/i.exec(url);
  if (host.endsWith("dart.fss.or.kr")) return receipt ? `DART ${receipt[1]}-${receipt[2]}-${receipt[3]}` : "DART";
  if (host.endsWith("kind.krx.co.kr")) return receipt ? `KIND ${receipt[1]}-${receipt[2]}-${receipt[3]}` : "KIND";
  if (host.endsWith("apgroup.com") || /\.pdf$/i.test(u.pathname)) {
    const file = u.pathname.split("/").pop() ?? "";
    const q =
      /(?:^|[_.\-])([1-4])Q[_ ]?(20\d{2})(?=[_.\-]|$)/i.exec(file) ??
      /(?:^|[_.\-])(20\d{2})\.([1-4])Q(?=[_.\-]|$)/i.exec(file) ??
      /(?:^|[_.\-])([1-4])Q(\d{2})(?=[_.\-]|$)/i.exec(file);
    if (!q) return "IR deck";
    const [quarter, year] = /^20\d{2}$/.test(q[1]) ? [q[2], q[1]] : [q[1], q[2].length === 2 ? `20${q[2]}` : q[2]];
    return `IR deck ${quarter}Q ${year}`;
  }
  return host;
}

/**
 * A short name for a point's filing, for a table cell: whose document and
 * when it was filed — "DART 2026-08-14", "KIND 2021-03-16", or the deck's
 * quarter, "IR deck 2Q 2026" (docName); "(two filings)" when the figure is one
 * filing's cumulative less another's. The whole source is the link's title.
 */
export function sourceLabel(source: string | undefined): string {
  const { text, href } = sourceParts(source);
  if (!href) return text || "—";
  const two = /\bminus\b/.test(source ?? "") && (source ?? "").match(/https?:\/\//g)!.length + ((source ?? "").match(/rcpNo \d{8}/g)?.length ?? 0) > 1;
  return `${docName(href)}${two ? " (two filings)" : ""}`;
}

/** "Parent-company revenue by region · basis not stated" → "Parent-company revenue by region". */
export function basisShort(chip: string): string {
  return chip.split(" · ")[0];
}

/** "Asia (아시아)" → "Asia"; "Other (기타 / 기타지역)" → "Other". The full label is the chip's title. */
export function lineShort(label: string): string {
  return label.replace(/\s*\([^)]*\)\s*$/, "").trim() || label;
}

/** Regions that read with "the" ("exports to the United States", "to the World"). */
const WITH_THE = new Set(["US", "UK", "ME", "WORLD"]);

/** "China + Hong Kong + Taiwan", "the World" — a comparator's regions, summed, as the fold's sentences say them. */
export function regionsShort(line: HistoryLineFold): string {
  return line.regions.map((r) => (WITH_THE.has(r.key) ? `the ${r.label}` : r.label)).join(" + ");
}

// ─── Lines ──────────────────────────────────────────────────────────────────

/** A line the chart draws: compared, with a comparator, and not merely listed. */
export function isDrawn(l: HistoryLineFold): boolean {
  return l.compared && l.comparator.link !== "none" && !l.listedOnly;
}

export function drawnLines(view: HistoryViewFold): HistoryLineFold[] {
  return view.lines.filter(isDrawn);
}

/** Why a line is not drawn, in one sentence — the card's "Not compared on this basis" and Reference both print it. */
function notDrawnReason(l: HistoryLineFold): string {
  return l.listedOnly ?? l.notCompared ?? "Not compared.";
}

/** Every other line, with the one sentence that says why it is not drawn. */
export function listedLines(view: HistoryViewFold): { line: HistoryLineFold; reason: string }[] {
  return view.lines.filter((l) => !isDrawn(l)).map((l) => ({ line: l, reason: notDrawnReason(l) }));
}

/** The words the card heads its listed lines with, and Reference's Long-run disclosure repeats. */
export const NOT_COMPARED_HEADING = "Not compared on this basis";

/**
 * A line's comparison as the Reference profile's Long-run disclosure says it,
 * split exactly as the card splits it (isDrawn): a drawn line names its
 * export link and regions; every other line reads "Not compared on this
 * basis", with the card's own reason where the line has a link on paper.
 * Amorepacific's IR-deck EMEA has a composite market link but one
 * like-for-like quarter, so the card lists it — and Reference printed it as
 * a compared market link.
 */
export function disclosureComparison(l: HistoryLineFold): { text: string; compared: boolean } {
  if (isDrawn(l)) return { text: `${l.comparator.link} link, ${l.comparator.mapping} — Korean exports to ${regionsPhrase(l.regions)}`, compared: true };
  if (l.comparator.link === "none") return { text: `${NOT_COMPARED_HEADING}: no export comparison`, compared: false };
  return { text: `${NOT_COMPARED_HEADING}: ${notDrawnReason(l)}`, compared: false };
}

/**
 * A trailing point's label starts "4 quarters to " — never "4Q to", which on
 * this board reads as the fourth quarter (4Q25). The fold writes the same words.
 */
export const TRAILING_PREFIX = "4 quarters to ";

export function pointsOf(l: HistoryLineFold, m: HistoryMeasure): HistoryPointFold[] {
  return m === "quarter" ? l.quarters : l.trailing;
}

/** The newest disclosed point of the line's current run (a run that stopped — Cosmax's exports — ends where it ends). */
export function latestPoint(l: HistoryLineFold, m: HistoryMeasure): HistoryPointFold | null {
  const run = l.runs[l.runs.length - 1]?.series;
  const pts = pointsOf(l, m).filter((p) => p.krwMn != null && (!run || p.series === run));
  return pts[pts.length - 1] ?? null;
}

// ─── Reasons ────────────────────────────────────────────────────────────────

const FLAG_WORDS: Record<PointFlag, string> = {
  conflict: "two prints of the quarter disagree",
  suspect: "the as-filed figure cannot be read as the quarter's sales",
  not_separable: "the quarter mixes two allocation bases",
  half: "half-year row",
  derived_restated_fy: "derived from a restated full year",
};

/** A flag that holds the point (and every comparison that uses it) — companyHistoryFold.HOLDING_FLAGS. */
export const HELD_FLAGS: readonly PointFlag[] = ["conflict", "suspect", "not_separable"];

/**
 * One reason in words — the same words as the fold's reasonText (a test pins
 * the two equal). A held point's note is read from the point's own run: LG
 * H&H files 2017 on two bases, so one quarter can be two points.
 */
export function reasonWords(f: Pick<CompanyHistoryFold, "events" | "windows">, line: HistoryLineFold, r: HistoryReason, series?: string): string {
  if (r.kind === "event") return f.events.find((e) => e.id === r.id)?.label ?? r.id;
  if (r.kind === "window") return f.windows.find((w) => w.id === r.id)?.why ?? r.id;
  if (r.kind === "flag") {
    const p = line.quarters.find((x) => x.q === r.q && (!series || x.series === series)) ?? line.quarters.find((x) => x.q === r.q);
    return `${qLabel(r.q)}: ${p?.note ?? FLAG_WORDS[r.flag]}`;
  }
  return `${qLabel(r.q)} is under the small-base bar (₩${SMALL_LINE_KRW_MN_PER_MONTH / 1000}bn a month)`;
}

/**
 * Withheld for the small-base bar alone — companyHistoryFold.smallBaseOnly's
 * twin (this module imports only types from the fold; a test pins the two).
 * No rate on a tiny year-earlier figure, but not a perimeter break: drawn and
 * worded neutral.
 */
export function smallBaseOnly(p: Pick<HistoryPointFold, "state" | "reasons">): boolean {
  return p.state === "withheld" && p.reasons.length > 0 && p.reasons.every((r) => r.kind === "small_base");
}

/** The legend's words for a neutral small-base tick. */
export const SMALL_BASE_LEGEND = `small base — the year-earlier figure under ₩${SMALL_LINE_KRW_MN_PER_MONTH / 1000}bn a month: no rate, not a break`;

/**
 * "Show the numbers" — the column that says why a quarter has no difference.
 * It holds the small-base rows as well as the breaks, so its header names both
 * and its tooltip says which is amber.
 */
export const TABLE_WHY_HEADER = "Not like-for-like · small base";
export const TABLE_WHY_TITLE = `Amber: not like-for-like — a declared break, a quality window or a held figure. Grey: ${SMALL_BASE_LEGEND}. Also: exports or USD/KRW not read, and quarters before the customs bank.`;

/** A count's words for its small-base quarters: "12 on a small base (…: no rate, not a break)". */
export function smallBaseClause(n: number): string {
  return `${n} on a small base (the year-earlier figure under ₩${SMALL_LINE_KRW_MN_PER_MONTH / 1000}bn a month: no rate, not a break)`;
}

/** Every reason of a point, de-duplicated, joined. */
export function reasonsText(f: Pick<CompanyHistoryFold, "events" | "windows">, line: HistoryLineFold, p: HistoryPointFold): string {
  return [...new Set(p.reasons.map((r) => reasonWords(f, line, r, p.series)))].join("; ");
}

/** The codes of a point's reasons ("C9", "#4"), for the table's break column. */
export function reasonCodes(f: Pick<CompanyHistoryFold, "events">, p: HistoryPointFold): string[] {
  const out: string[] = [];
  for (const r of p.reasons) {
    if (r.kind === "event") {
      const e = f.events.find((x) => x.id === r.id);
      if (e) out.push(eventCode(e));
    } else if (r.kind === "window") out.push("window");
    else if (r.kind === "flag") out.push(`${qLabel(r.q)} held`);
    else out.push("small base");
  }
  return [...new Set(out)];
}

// ─── The chart ──────────────────────────────────────────────────────────────

export interface ChartSlot {
  q: string;
  label: string;
  point: HistoryPointFold | null;
  /** USD rate, like-for-like points only. */
  company: number | null;
  /** The market's rate, at like-for-like points only (the pair is drawn together or not at all). */
  market: number | null;
  diffPp: number | null;
  /** The company side is not like-for-like: an amber tick on the zero line. */
  tick: boolean;
  /** Withheld for the small-base bar alone: a neutral tick instead (not a break). */
  small: boolean;
  /** The quarter itself is held (conflict, suspect, not separable): an amber dot instead of the tick. */
  held: boolean;
  /** Like-for-like, but not every export month of the window was read: hatched. */
  unread: boolean;
  markers: { id: string; marker: string }[];
}

export interface ChartModel {
  slots: ChartSlot[];
  /** Where one run hands over to the next (LG H&H before and after IFRS 15): a divider, never a joined line. */
  dividers: { index: number; label: string }[];
  y: { lo: number; hi: number; ticks: number[] };
  /** The market's quarter so far (single-quarter mode): a hollow dashed point at the right edge. */
  running: { index: number; label: string; months: number; of: number; growth: number | null; unread: string | null; companyWithheld: string | null } | null;
  diff: { cap: number };
  /** A line the company stopped disclosing (Cosmax's direct exports from 3Q25): where it ends, and from when. */
  end: { index: number; label: string } | null;
  /** The line's share of revenue by fiscal year, placed on the same x-scale. */
  share: { from: number; to: number; period: string; share: number | null }[];
}

/**
 * The quarters on the x-axis, shared by every drawn line of a view so the
 * frame does not move when the reader switches lines: from the first quarter
 * any of them can be compared to the newest quarter filed — or, in
 * single-quarter mode, the quarter the export months have reached.
 */
export function chartDomain(view: HistoryViewFold, m: HistoryMeasure): string[] {
  const lines = drawnLines(view);
  const since = lines.map((l) => l.counts[m].since).filter((x): x is string => !!x && Q_RE.test(x));
  if (!since.length) return [];
  let to = -Infinity;
  for (const l of lines) {
    const p = latestPoint(l, m);
    if (p && Q_RE.test(p.q)) to = Math.max(to, qIndex(p.q));
    if (m === "quarter" && l.running) to = Math.max(to, qIndex(l.running.quarter));
  }
  const from = Math.min(...since.map(qIndex));
  if (!Number.isFinite(to) || to < from) return [];
  return Array.from({ length: to - from + 1 }, (_, k) => qAt(from + k));
}

/** Signed "nice" ticks over [lo, hi], zero always on a tick. */
export function signedTicks(lo: number, hi: number): { lo: number; hi: number; ticks: number[] } {
  const a = Math.min(0, lo);
  const b = Math.max(0, hi);
  const span = Math.max(b - a, 0.05);
  const mag = 10 ** Math.floor(Math.log10(span));
  // The smallest step that gives three to six intervals; otherwise the magnitude.
  const candidates = [mag / 10, mag].flatMap((m) => [1, 2, 2.5, 5].map((f) => f * m));
  const step =
    candidates.find((s) => {
      const n = Math.ceil(b / s - 1e-9) - Math.floor(a / s + 1e-9);
      return n >= 3 && n <= 6;
    }) ?? mag;
  // Integer multiples of the step, so zero is exactly a tick (summing steps drifts to −2.8e−17).
  const i0 = Math.floor(a / step + 1e-9);
  const i1 = Math.max(i0 + 1, Math.ceil(b / step - 1e-9));
  const ticks: number[] = [];
  for (let i = i0; i <= i1; i++) ticks.push(i === 0 ? 0 : Number((i * step).toPrecision(12)));
  return { lo: ticks[0], hi: ticks[ticks.length - 1], ticks };
}

function shareSpan(period: string): { year: number; q0: number; q1: number } | null {
  let m = /^FY(\d{4})$/.exec(period);
  if (m) return { year: Number(m[1]), q0: 1, q1: 4 };
  m = /^H1 (\d{4})$/.exec(period);
  if (m) return { year: Number(m[1]), q0: 1, q1: 2 };
  m = /^9M (\d{4})$/.exec(period);
  if (m) return { year: Number(m[1]), q0: 1, q1: 3 };
  m = /^1Q(\d{2})$/.exec(period);
  if (m) return { year: 2000 + Number(m[1]), q0: 1, q1: 1 };
  return null;
}

export function chartModel(line: HistoryLineFold, m: HistoryMeasure, domain: string[]): ChartModel {
  const at = new Map<string, HistoryPointFold>();
  // Event letters sit under their quarter whether or not that quarter has a comparison (an export line that stopped).
  const markersAt = new Map<string, { id: string; marker: string }[]>();
  for (const p of pointsOf(line, m)) {
    if (!Q_RE.test(p.q)) continue;
    if (p.markers.length) markersAt.set(p.q, [...(markersAt.get(p.q) ?? []), ...p.markers.filter((x) => !(markersAt.get(p.q) ?? []).some((y) => y.id === x.id))]);
    if (p.state !== "no_prior" && p.state !== "not_disclosed") at.set(p.q, p);
  }
  // A quarter with no comparison but a figure (a run's first year) keeps its point for the table, not the chart.
  const slots: ChartSlot[] = domain.map((q) => {
    const p = at.get(q) ?? null;
    const lfl = !!p && p.likeForLike && p.state !== "before_bank";
    const company = lfl && p!.yoy.usd != null ? p!.yoy.usd : null;
    const market = lfl && p!.market?.growth != null ? p!.market.growth : null;
    const held = !!p && p.state === "withheld" && !!p.flag && HELD_FLAGS.includes(p.flag);
    const small = !!p && !held && smallBaseOnly(p);
    return {
      q,
      label: m === "quarter" ? qLabel(q) : `${TRAILING_PREFIX}${qLabel(q)}`,
      point: p,
      company,
      market,
      diffPp: p?.state === "compared" ? p.diffPp : null,
      tick: !!p && p.state === "withheld" && !held && !small,
      small,
      held,
      unread: !!p && p.state === "market_withheld" && !!p.market?.withheld && p.market.withheld.kind !== "before_bank",
      markers: markersAt.get(q) ?? [],
    };
  });

  const dividers: ChartModel["dividers"] = [];
  let prev: { i: number; series: string } | null = null;
  slots.forEach((s, i) => {
    if (!s.point) return;
    if (prev && prev.series !== s.point.series) {
      const run = line.runs.find((r) => r.series === s.point!.series);
      const before = line.runs.find((r) => r.series === prev!.series);
      dividers.push({ index: i, label: before?.basis === "pre_ifrs15" ? `IFRS 15 basis from ${qLabel(s.q)}` : `${run?.label ?? "new run"} from ${qLabel(s.q)}` });
    }
    prev = { i, series: s.point.series };
  });

  let running: ChartModel["running"] = null;
  if (m === "quarter" && line.running) {
    const index = domain.indexOf(line.running.quarter);
    if (index >= 0) {
      const w = line.running.market.withheld;
      running = {
        index,
        label: line.running.label,
        months: line.running.months,
        of: line.running.of,
        growth: line.running.market.growth,
        unread: w && w.kind !== "before_bank" ? ("gaps" in w && w.gaps?.length ? w.gaps.join("; ") : w.text) : null,
        companyWithheld: line.running.companyWithheld,
      };
    }
  }

  const vals = slots.flatMap((s) => [s.company, s.market]).filter((v): v is number => v != null);
  if (running?.growth != null) vals.push(running.growth);
  const clip = (v: number) => Math.max(-Y_CLIP, Math.min(Y_CLIP, v));
  const y = signedTicks(vals.length ? clip(Math.min(...vals)) : -0.1, vals.length ? clip(Math.max(...vals)) : 0.1);

  const diffs = slots.map((s) => Math.abs(s.diffPp ?? 0));
  const maxDiff = Math.max(10, ...diffs);
  const cap = Math.min(100, niceCeil(maxDiff));

  const share: ChartModel["share"] = [];
  if (domain.length) {
    const first = qIndex(domain[0]);
    const last = qIndex(domain[domain.length - 1]);
    for (const s of line.share) {
      const span = shareSpan(s.period);
      if (!span) continue;
      const a = Math.max(first, span.year * 4 + span.q0 - 1);
      const b = Math.min(last, span.year * 4 + span.q1 - 1);
      if (a > b) continue;
      share.push({ from: a - first, to: b - first, period: s.period, share: s.share });
    }
  }
  // A run that stops before the newest quarter filed, its later quarters filed as "not disclosed".
  let end: ChartModel["end"] = null;
  const last = latestPoint(line, m);
  if (last) {
    const after = pointsOf(line, m).filter((p) => p.series === last.series && p.q > last.q);
    const i = domain.indexOf(last.q);
    if (i >= 0 && after.length && after.every((p) => p.krwMn == null)) end = { index: i, label: `not disclosed from ${qLabel(after[0].q)}` };
  }
  return { slots, dividers, y, running, diff: { cap }, end, share };
}

function niceCeil(x: number): number {
  const mag = 10 ** Math.floor(Math.log10(x));
  for (const f of [1, 2, 2.5, 5, 10]) if (f * mag >= x - 1e-9) return f * mag;
  return 10 * mag;
}

/**
 * A share of revenue, to one decimal — and "under 0.1%" rather than a "0.0%"
 * that reads as nothing at all (LG H&H Latin America, 0.04% of H1 2026).
 */
export function sharePct(x: number): string {
  return x > 0 && x < 0.0005 ? "under 0.1%" : `${(x * 100).toFixed(1)}%`;
}

/**
 * The legend's name for the dashed line: the region itself when there is one
 * ("Korean exports to the World", "… to China"), else how many are summed.
 */
export function exportsLegend(line: HistoryLineFold): string {
  const n = line.regions.length;
  if (n <= 1) return `Korean exports to ${regionsShort(line)}`;
  const words = ["", "", "two", "three", "four", "five", "six"];
  return `Korean exports to its ${words[n] ?? n} regions, summed`;
}

/** Is a share strip worth drawing? Not for a line that IS the total (an ODM's parent revenue is 100% every year). */
export function shareShown(line: HistoryLineFold): boolean {
  const xs = line.share.map((s) => s.share).filter((v): v is number => v != null);
  return xs.length > 0 && xs.some((v) => v < 0.995);
}

/**
 * The line's size, as the sentence under the line chips: "Share of revenue
 * on this basis: 2.9–7.9% a year, FY2017–FY2025; 7.2% in H1 2026." Null for a
 * line that is the whole total (shareShown).
 */
export function shareText(line: HistoryLineFold): string | null {
  if (!shareShown(line)) return null;
  const rows = line.share.filter((s): s is { period: string; share: number } => s.share != null);
  const full = rows.filter((s) => s.period.startsWith("FY"));
  const last = rows[rows.length - 1];
  const p = sharePct;
  const parts: string[] = [];
  if (full.length > 1) {
    const xs = full.map((s) => s.share);
    parts.push(`${p(Math.min(...xs))}–${p(Math.max(...xs))} a year, ${full[0].period}–${full[full.length - 1].period}`);
  } else if (full.length === 1) parts.push(`${p(full[0].share)} in ${full[0].period}`);
  if (last && !last.period.startsWith("FY")) parts.push(`${p(last.share)} in ${last.period}`);
  return parts.length ? `Share of revenue on this basis: ${parts.join("; ")}.` : null;
}

// ─── Words ──────────────────────────────────────────────────────────────────

const STATE_TEXT: Record<HistoryPointState, string> = {
  compared: "compared",
  like_for_like: "like-for-like",
  withheld: "not like-for-like",
  market_withheld: "exports not read in full",
  fx_withheld: "USD/KRW not read",
  before_bank: "before the customs bank",
  no_prior: "no year-earlier figure",
  not_disclosed: "not disclosed",
};

export function stateText(s: HistoryPointState): string {
  return STATE_TEXT[s];
}

/** "2Q26 against 2Q25" · "four quarters to 2Q26 against the four to 2Q25". */
export function periodText(p: HistoryPointFold, m: HistoryMeasure): string {
  if (m === "trailing") return `four quarters to ${qLabel(p.q)} against the four to ${qLabel(p.prior?.q ?? p.q)}`;
  return `${p.label} against ${p.prior ? qLabel(p.prior.q) : "a year earlier"}`;
}

/** Why the market side is missing, in words (amber unless it is simply before the bank). */
export function marketGap(p: HistoryPointFold): { text: string; caution: boolean } | null {
  const w = p.market?.withheld;
  if (!w) return null;
  if (w.kind === "before_bank") return { text: w.text, caution: false };
  const gaps = "gaps" in w && w.gaps?.length ? w.gaps.join("; ") : null;
  return { text: gaps ? `exports not read in full — ${gaps}` : w.text, caution: true };
}

export interface StatBox {
  label: string;
  value: string;
  /** The value's direction for green/red — only the difference box carries one. */
  diffPp?: number | null;
  sub: string;
  caution: boolean;
  /** The amber outline: the latest comparison is not like-for-like. */
  outline?: boolean;
}

/** The three stat boxes for the line's newest point. */
export function statBoxes(f: Pick<CompanyHistoryFold, "events" | "windows">, line: HistoryLineFold, m: HistoryMeasure): { period: string; boxes: [StatBox, StatBox, StatBox] } | null {
  const p = latestPoint(line, m);
  if (!p) return null;
  const period = periodText(p, m);
  const small = smallBaseOnly(p);
  const withheld = p.state === "withheld" && !small;
  const company: StatBox = {
    label: `${lineShort(line.label)}, USD`,
    value: pct(p.yoy.usd),
    sub: p.yoy.krw == null ? (p.state === "no_prior" ? "no year-earlier figure" : "—") : `${pct(p.yoy.krw)} in KRW${p.state === "withheld" ? " · as filed" : ""}`,
    caution: p.state === "fx_withheld",
  };
  const mg = marketGap(p);
  const market: StatBox = {
    label: `Exports to ${regionsShort(line)}`,
    value: p.market?.growth != null ? pct(p.market.growth) : mg?.caution ? "not read" : "—",
    sub: p.market?.growth != null ? "Korea Customs, FOB USD, same months" : (mg?.text ?? "no comparison"),
    caution: !!mg?.caution && p.market?.growth == null,
  };
  let diff: StatBox;
  if (p.state === "compared") diff = { label: "Difference", value: pp(p.diffPp), diffPp: p.diffPp, sub: "company − exports, pp", caution: false };
  // A small base is no rate, not a break: neutral, no amber outline.
  else if (small) diff = { label: "Difference", value: "no rate", sub: `no rate: ${reasonsText(f, line, p)}`, caution: false };
  else if (withheld) diff = { label: "Difference", value: "withheld", sub: `not like-for-like: ${reasonsText(f, line, p)}`, caution: true, outline: true };
  else if (p.state === "market_withheld") diff = { label: "Difference", value: "withheld", sub: "until every export month of both windows is read", caution: true };
  else if (p.state === "fx_withheld") diff = { label: "Difference", value: "withheld", sub: "a USD/KRW average is missing; the KRW rate is kept", caution: true };
  else diff = { label: "Difference", value: "—", sub: stateText(p.state), caution: false };
  return { period, boxes: [company, market, diff] };
}

/** "Exports to the comparator, by member: China 45% → 34% · Hong Kong 33% → 13% … (12 months to Aug 2017 → to Aug 2026)". */
export function mixText(line: HistoryLineFold): { text: string; caution: boolean } | null {
  const mix = line.mix;
  if (!mix) return null;
  if (!mix.windows.length) return { text: `Comparator mix: ${mix.note ?? "not available"}`, caution: true };
  const first = mix.windows[0];
  const last = mix.windows[mix.windows.length - 1];
  const share = (x: number) => `${Math.round(x * 100)}%`;
  const parts = first.shares.map((s) => {
    const l = last.shares.find((x) => x.key === s.key);
    return first === last || !l ? `${s.label} ${share(s.share)}` : `${s.label} ${share(s.share)} → ${share(l.share)}`;
  });
  const when = first === last ? `12 months to ${monthLabel(first.to)}` : `12 months to ${monthLabel(first.to)} → to ${monthLabel(last.to)}`;
  return { text: `What the summed exports are made of (${when}): ${parts.join(" · ")}.`, caution: false };
}

/**
 * The line's events, keeping their numbers (the numbers are the date order):
 * first the breaks that withhold quarters, newest first, then the notes that
 * withhold nothing, newest first. The card shows the first four (two on a
 * phone), so a break that makes gaps in the chart is never pushed into
 * Reference by later notes — Kolmar's toothpaste restatement, the only break
 * gapping its revenue line, sat fifth behind three subsidiary notes.
 */
export function lineEvents(f: Pick<CompanyHistoryFold, "events">, line: HistoryLineFold): HistoryEventFold[] {
  const ids = new Set(line.runs.map((r) => r.series));
  const withholds = (e: HistoryEventFold) => (e.effect === "withhold" && e.window ? 1 : 0);
  return f.events.filter((e) => e.lines.some((s) => ids.has(s))).sort((a, b) => withholds(b) - withholds(a) || b.number - a.number);
}

/** The card shows this many of a line's breaks on a phone, and this many from `md`; the rest are in Reference. */
export const BREAKS_SHOWN = { phone: 2, wide: 4 } as const;

/**
 * The words of the card's link to the full break list, at each width: the
 * visible label, then words for a screen reader that say whose breaks. The
 * visible label comes FIRST in the accessible name (WCAG 2.5.3, label in
 * name): an aria-label of other words ("Every declared break of LG H&H…")
 * meant a voice-control reader saying "click 6 more in Reference" — what the
 * link reads — matched nothing. Null at a width that shows every break.
 */
export function breakListLink(name: string, count: number): { phone: { label: string; context: string }; wide: { label: string; context: string } } | null {
  if (count <= BREAKS_SHOWN.phone) return null;
  const more = (n: number) => ({ label: `+${n} more in Reference`, context: ` — ${name}’s declared breaks, with sources` });
  return {
    phone: more(count - BREAKS_SHOWN.phone),
    wide: count > BREAKS_SHOWN.wide ? more(count - BREAKS_SHOWN.wide) : { label: "Every break, with sources, in Reference", context: ` — ${name}’s declared breaks` },
  };
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL_MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2020-11-13" → "13 Nov 2020"; "2016-06" → "Jun 2016". Null when it is not a calendar date. */
function dateWords(y: string, m: string, d?: string): string | null {
  const mi = Number(m);
  if (!(mi >= 1 && mi <= 12)) return null;
  if (d == null) return `${MON[mi - 1]} ${y}`;
  const di = Number(d);
  return di >= 1 && di <= 31 ? `${di} ${MON[mi - 1]} ${y}` : null;
}

/**
 * An event's date at the precision the filing gives, in ONE format for every
 * precision — day, month (or months) and year in words: "13 Nov 2020",
 * "Jun 2025", "Oct–Dec 2023" (a quarter), "Jan–Jun 2026" (a half), "2025".
 * The list used to switch between "2020-11-13", "Jun 2025" and "4Q23".
 */
export function eventDate(e: Pick<HistoryEventFold, "date" | "precision">): string {
  const { from, to } = e.date;
  const [fy, fm, fd] = from.split("-");
  const [ty, tm] = to.split("-");
  if (e.precision === "day") return dateWords(fy, fm, fd) ?? from;
  if (e.precision === "month") return dateWords(fy, fm) ?? from;
  if (e.precision === "year") return fy;
  // A quarter or a half: its months, then the year ("Oct–Dec 2023"); across a year end, each month with its year.
  if (fy === ty) return fm === tm ? `${MON[Number(fm) - 1]} ${fy}` : `${MON[Number(fm) - 1]}–${MON[Number(tm) - 1]} ${fy}`;
  return `${MON[Number(fm) - 1]} ${fy}–${MON[Number(tm) - 1]} ${ty}`;
}

/**
 * Dates written inside an event's words, in the list's one format: ISO days
 * ("2022-10-27" → "27 Oct 2022"), year-months ("2016-06" → "Jun 2016") and
 * full month names ("June 2016" → "Jun 2016"). The records keep the forms
 * the filings were read in; the lists print one.
 */
export function listDates(text: string): string {
  return text
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y, mo, d) => dateWords(y, mo, d) ?? m)
    .replace(/\b(\d{4})-(\d{2})\b(?!-\d)/g, (m, y, mo) => dateWords(y, mo) ?? m)
    .replace(new RegExp(`\\b(${FULL_MONTH.join("|")}) (\\d{4})\\b`, "g"), (_m, name: string, y: string) => `${MON[FULL_MONTH.indexOf(name)]} ${y}`);
}

const escapeRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * An event's headline for a list that prints its date first: the label with
 * the event's own date taken out ("13 Nov 2020 · REACH (North America,
 * Europe) and Euthymol (global) rights acquired", not "… acquired
 * 2020-11-13"), and any other date in the list's format. The label keeps its
 * date where it stands alone (a withheld quarter's reason, the chart readout).
 */
export function eventHeadline(e: Pick<HistoryEventFold, "date" | "precision" | "label">): string {
  const { from } = e.date;
  const tokens: string[] = [];
  if (e.precision === "day") tokens.push(from);
  if (e.precision === "day" || e.precision === "month") tokens.push(from.slice(0, 7));
  if (e.precision === "quarter") tokens.push(qLabel(`${from.slice(0, 4)}-Q${Math.floor((Number(from.slice(5, 7)) - 1) / 3) + 1}`));
  if (e.precision === "half") tokens.push(`${Number(from.slice(5, 7)) <= 6 ? "H1" : "H2"} ${from.slice(0, 4)}`);
  let t = e.label;
  for (const tok of tokens) {
    const x = escapeRe(tok);
    t = t.replace(new RegExp(`^${x}\\s+`), "").replace(new RegExp(`(?:,\\s*|\\s+(?:on|in|from)\\s+|\\s+)${x}(?![\\w-])`, "g"), "");
  }
  // A standard adopted on 1 January: "IFRS 15 from 2018" beside "1 Jan 2018".
  if (e.precision === "day" && from.endsWith("-01-01")) t = t.replace(new RegExp(`\\s+from\\s+${from.slice(0, 4)}\\b`), "");
  t = listDates(t).replace(/\s{2,}/g, " ").replace(/\s+([;,)])/g, "$1").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** An event's code in a table cell: its letter and number ("T7"), or the number alone ("#4") for an event on no drawn line. */
export function eventCode(e: Pick<HistoryEventFold, "marker" | "number">): string {
  return e.marker ? `${e.marker}${e.number}` : `#${e.number}`;
}

/** "withholds 2Q24–2Q25" or "a note; nothing withheld". */
export function eventWindow(e: Pick<HistoryEventFold, "window" | "effect">): string {
  if (e.effect !== "withhold" || !e.window) return "noted; nothing withheld";
  return e.window.from === e.window.to ? `withholds ${qLabel(e.window.from)}` : `withholds ${qLabel(e.window.from)}–${qLabel(e.window.to)}`;
}

/** The hovered (or newest) slot as a readout line. */
export function readout(
  f: Pick<CompanyHistoryFold, "events" | "windows">,
  line: HistoryLineFold,
  s: ChartSlot,
  m: HistoryMeasure,
): { head: string; parts: { text: string; tone: "text" | "faint" | "caution" | "diff"; diffPp?: number | null }[] } {
  const p = s.point;
  const head = !p ? s.label : m === "quarter" ? `${p.label} vs ${p.prior ? qLabel(p.prior.q) : "a year earlier"}` : `${p.label} vs the four before`;
  const parts: ReturnType<typeof readout>["parts"] = [];
  if (!p) {
    parts.push({ text: "no comparison for this quarter", tone: "faint" });
  } else if (p.state === "withheld") {
    if (smallBaseOnly(p)) parts.push({ text: `small base, no rate: ${reasonsText(f, line, p)}`, tone: "faint" });
    else parts.push({ text: `not like-for-like: ${reasonsText(f, line, p)}`, tone: "caution" });
    parts.push({ text: "the as-filed figures are in the table", tone: "faint" });
  } else if (p.state === "before_bank" || p.state === "no_prior" || p.state === "not_disclosed") {
    parts.push({ text: stateText(p.state), tone: "faint" });
  } else {
    parts.push({ text: `company ${pct(p.yoy.usd)} USD (${pct(p.yoy.krw)} KRW)`, tone: "text" });
    if (p.market?.growth != null) parts.push({ text: `exports ${pct(p.market.growth)}`, tone: "text" });
    else {
      const g = marketGap(p);
      if (g) parts.push({ text: g.text, tone: g.caution ? "caution" : "faint" });
    }
    if (p.state === "compared") parts.push({ text: `difference ${pp(p.diffPp)}`, tone: "diff", diffPp: p.diffPp });
    if (p.state === "fx_withheld") parts.push({ text: "USD/KRW not read: USD rate withheld, KRW kept", tone: "caution" });
  }
  for (const mk of s.markers) {
    const e = f.events.find((x) => x.id === mk.id);
    if (e) parts.push({ text: `${mk.marker} · ${e.label}`, tone: "faint" });
  }
  return { head, parts };
}

/** The running quarter's readout. */
export function runningText(r: NonNullable<ChartModel["running"]>): { text: string; caution: boolean } {
  if (r.growth == null) return { text: `${r.months} of ${r.of} months: ${r.unread ? `exports not read in full — ${r.unread}` : "exports not read"}`, caution: true };
  return {
    text: `${r.months} of ${r.of} months: exports ${pct(r.growth)} against the same months a year earlier; the company has not filed the quarter${r.companyWithheld ? `, and its comparison will be withheld (${r.companyWithheld})` : ""}`,
    caution: false,
  };
}

/** A chart's accessible name, with the latest numbers in it. */
export function chartLabel(companyName: string, line: HistoryLineFold, m: HistoryMeasure, f: Pick<CompanyHistoryFold, "events" | "windows">): string {
  const s = statBoxes(f, line, m);
  const what = `${companyName}, ${lineShort(line.label)}: ${m === "quarter" ? "each quarter" : "each trailing four quarters"} against a year earlier, in USD, with Korea's cosmetics exports to ${regionsShort(line)} over the same months`;
  if (!s) return `${what}.`;
  const [a, b, c] = s.boxes;
  return `${what}. Latest, ${s.period}: company ${a.value}; exports ${b.value}; difference ${c.value}${c.outline ? ` (${c.sub})` : ""}. Use the arrow keys to read each quarter.`;
}

/**
 * A listed line's count, for its listing: "12 of 42 quarters like-for-like
 * since 1Q16". Its own rates are NOT printed here — a line that is not
 * compared shows its year-on-year in the table only (judged spec, LG H&H
 * 'lines_shown'): beside the reason it is not compared, a bare rate reads
 * as a finding, and the newest one is often a perimeter spike or a negative
 * derived quarter (LG H&H Latin America 2Q26 is −₩188mn, "−104%"), which
 * the table prints with its flag and the reason it is held.
 */
export function listedSummary(line: HistoryLineFold): string {
  const c = line.counts.quarter;
  const table = "each quarter as filed, with its rate, in the table below";
  if (!line.quarters.some((p) => p.krwMn != null)) return "No disclosed quarter";
  // A small base is counted apart, as the card's summary does: "12 of 42" is never read as thirty breaks.
  return c.n ? `${c.lfl} of ${c.n} quarters like-for-like since ${qLabel(c.since!)}${c.small > 0 ? `; ${smallBaseClause(c.small)}` : ""} · ${table}` : `No year-on-year quarter yet · ${table}`;
}

/** Every sentence this module writes for a fold, for the banned-words test. */
export function viewSentences(f: CompanyHistoryFold): string[] {
  const out: string[] = [];
  for (const v of f.views)
    for (const l of v.lines) {
      for (const m of ["quarter", "trailing"] as const) {
        const s = statBoxes(f, l, m);
        if (s) out.push(s.period, ...s.boxes.flatMap((b) => [b.label, b.value, b.sub]));
        out.push(chartLabel(f.name, l, m, f));
        const domain = chartDomain(v, m);
        if (isDrawn(l) && domain.length) {
          const model = chartModel(l, m, domain);
          for (const slot of model.slots) {
            const r = readout(f, l, slot, m);
            out.push(r.head, ...r.parts.map((x) => x.text));
          }
          if (model.running) out.push(runningText(model.running).text);
          for (const d of model.dividers) out.push(d.label);
        }
      }
      const mx = mixText(l);
      if (mx) out.push(mx.text);
      const sh = shareText(l);
      if (sh) out.push(sh);
      out.push(listedSummary(l), exportsLegend(l));
      const dc = disclosureCount(l);
      if (dc) out.push(dc);
    }
  for (const e of f.events) out.push(eventDate(e), eventWindow(e));
  return out;
}

// ─── Fixed copy ─────────────────────────────────────────────────────────────

export const HISTORY_IDENTITY = "A line's growth = its export market's growth + the difference (pp), quarter by quarter";

export const HISTORY_LEDE =
  "Revenue by region as each company files it, set against Korea Customs exports (FOB USD) to the regions the line maps to over the same three months a year apart, in USD at each quarter's own average USD/KRW. " +
  "One disclosure basis per chart, never spliced. A quarter that a declared acquisition, disposal or restatement touches is a gap, never adjusted; the event's disclosed size is printed beside it. " +
  "Four companies in a fixed order, the most direct export links first — not ranked; there is no score.";

/** The lede on a phone: the same rules, fewer words (the full one from `sm`). */
export const HISTORY_LEDE_SHORT =
  "Filed revenue by region against Korea Customs exports to the same regions, same months a year apart, in USD. One basis per chart; a quarter a declared break touches is a gap, never adjusted. Fixed order; no score.";

// ─── Reference: long-run disclosure ─────────────────────────────────────────

const IN_SPAN: HistoryPointState[] = ["compared", "withheld", "market_withheld", "fx_withheld", "like_for_like"];

/** The like-for-like quarters of a line as ranges: "4Q17–3Q19, 1Q21, 3Q22–2Q26". */
export function lflRanges(points: HistoryPointFold[]): string[] {
  return quarterRanges(points, (p) => p.likeForLike);
}

/** The quarters withheld for the small-base bar alone, as ranges — no rate, but not breaks. */
export function smallBaseRanges(points: HistoryPointFold[]): string[] {
  return quarterRanges(points, smallBaseOnly);
}

/**
 * A line's count for its Long-run disclosure: "like-for-like 17 of 35 quarters
 * since 4Q17: 1Q18, …; 12 on a small base (…): 1Q21–4Q22, …". The small-base
 * quarters are counted and listed apart, as the card's summary counts them —
 * left out of both, the ranges read as eighteen breaks against six amber ticks.
 */
export function disclosureCount(line: Pick<HistoryLineFold, "counts" | "quarters">): string | null {
  const c = line.counts.quarter;
  if (!c.n) return null;
  const lfl = lflRanges(line.quarters);
  const small = c.small > 0 ? smallBaseRanges(line.quarters) : [];
  return (
    `like-for-like ${c.lfl} of ${c.n} quarters since ${qLabel(c.since!)}${lfl.length ? `: ${lfl.join(", ")}` : ""}` +
    (c.small > 0 ? `; ${smallBaseClause(c.small)}${small.length ? `: ${small.join(", ")}` : ""}` : "")
  );
}

function quarterRanges(points: HistoryPointFold[], keep: (p: HistoryPointFold) => boolean): string[] {
  const idx = [...new Set(points.filter((p) => Q_RE.test(p.q) && IN_SPAN.includes(p.state) && keep(p)).map((p) => qIndex(p.q)))].sort((a, b) => a - b);
  const out: string[] = [];
  let start: number | null = null;
  let prev: number | null = null;
  for (const i of [...idx, Infinity]) {
    if (start != null && prev != null && i !== prev + 1) {
      out.push(start === prev ? qLabel(qAt(start)) : `${qLabel(qAt(start))}–${qLabel(qAt(prev))}`);
      start = null;
    }
    if (start == null) start = i;
    prev = i;
  }
  return out;
}

/** "Asia (Parent-company revenue by region), North America (DART consolidated note)" — the lines an event sits on. */
export function eventLines(f: Pick<CompanyHistoryFold, "views">, e: Pick<HistoryEventFold, "lines">): string {
  const names: string[] = [];
  for (const v of f.views)
    for (const l of v.lines)
      if (l.runs.some((r) => e.lines.includes(r.series))) {
        const n = `${lineShort(l.label)} (${basisShort(v.chip)})`;
        if (!names.includes(n)) names.push(n);
      }
  return names.join(", ");
}

/** A run's span: "1Q16–2Q26" (a half-year row as "H1 2016"). */
export function runSpan(r: { from: string; to: string }): string {
  return `${qLabel(r.from)}–${qLabel(r.to)}`;
}
