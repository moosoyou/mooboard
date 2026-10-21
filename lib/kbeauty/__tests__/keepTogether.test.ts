import { createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KeepTogether, LETTER_TICKERS, keepTogether, keepTogetherIn } from "../keepTogether";
import { ABOUT_THE_DATA } from "../aboutData";
import { K_BRAND_DEFINITION, RANK_DEFINITION, SLOT_CHANGE_CAVEAT, SLOT_DEFINITION, snapshotLine } from "../amazonTerms";
import { KBEAUTY_COMPANIES } from "../universe";

const NB = " ";
const HY = "‑";
/** What a reader's eye sees: the no-break characters as the plain ones they stand for. */
const plain = (s: string) => s.replace(/ /g, " ").replace(/‑/g, "-");

describe("keepTogether — one set of no-break rules for display text", () => {
  it("holds a space before '—', '–' and '·' to the word before it, so the mark never begins a line", () => {
    expect(keepTogether("Private owner — no tradable expression")).toBe(`Private owner${NB}— no tradable expression`);
    expect(keepTogether("Germany · 21 Oct")).toBe(`Germany${NB}· 21${NB}Oct`);
    expect(keepTogether("29 Sep – 5 Oct")).toBe(`29${NB}Sep${NB}– 5${NB}Oct`);
    // The break stays after the mark, and a range without spaces is left as it is.
    expect(keepTogether("a · b")).toBe(`a${NB}· b`);
    expect(keepTogether("1–30 · 31–50")).toBe(`1–30${NB}· 31–50`);
    // A leading space (a flex item's, which collapses) is left alone: there is no word before it to hold.
    expect(keepTogether(" · biggest single climb")).toBe(" · biggest single climb");
  });

  it("holds a date together: day and month, and month and year", () => {
    expect(keepTogether("the turnover of 8 Oct")).toBe(`the turnover of 8${NB}Oct`);
    expect(keepTogether("to 21 Oct 2026 on Beauty")).toBe(`to 21${NB}Oct${NB}2026 on Beauty`);
    expect(keepTogether("since October 2024")).toBe(`since October${NB}2024`);
    expect(keepTogether("the 12 months to Aug 2025")).toBe(`the 12 months to Aug${NB}2025`);
    expect(keepTogether("22 Sep–7 Oct")).toBe(`22${NB}Sep–7${NB}Oct`);
    expect(keepTogether("8–14 Oct vs 15–21 Oct")).toBe(`8–14${NB}Oct vs 15–21${NB}Oct`);
    expect(keepTogether("1 Sept, 30 September 2026, 4 June")).toBe(`1${NB}Sept, 30${NB}September${NB}2026, 4${NB}June`);
    // Not a date: a count before a lower-case word, a year alone, a four-digit number before a month.
    expect(keepTogether("the 30 days to 21 Oct")).toBe(`the 30 days to 21${NB}Oct`);
    expect(keepTogether("2026 Oct")).toBe("2026 Oct");
    expect(keepTogether("in 2025, may rise")).toBe("in 2025, may rise");
    // An ISO date to the word before it: "2026-09-29" sat alone on a History line at 320.
    expect(keepTogether("none on KRX KIND through 2026-09-29")).toBe(`none on KRX KIND through${NB}2026-09-29`);
    expect(keepTogether("delisted — taken private 2024-10")).toBe(`delisted${NB}— taken private${NB}2024-10`);
  });

  it("gives 'top-10' and 'K-brand(s)' a non-breaking hyphen, and no other hyphen", () => {
    expect(keepTogether("30 top-10 listing-days")).toBe(`30 top${HY}10 listing-days`);
    expect(keepTogether("Top-30: K-brand slots")).toBe(`Top${HY}30: K${HY}brand slots`);
    expect(keepTogether("≥12 K-brands, a K-brand's")).toBe(`≥12 K${HY}brands, a K${HY}brand's`);
    expect(keepTogether("K-beauty, slot-days, market-wide, 7-day, top-ranked")).toBe("K-beauty, slot-days, market-wide, 7-day, top-ranked");
    // "top 100" with a space is held too ("100" alone on a line at 320); "top listing" is not a number.
    expect(keepTogether("the Amazon Best Sellers top 100, its top listing")).toBe(`the Amazon Best Sellers top${NB}100, its top listing`);
  });

  it("holds a ticker to the word before it", () => {
    expect(keepTogether("so their slots count for 002790.KS.")).toBe(`so their slots count for${NB}002790.KS.`);
    expect(keepTogether("via CJ Corp 001040.KS")).toBe(`via CJ Corp${NB}001040.KS`);
    expect(keepTogether("(The Estée Lauder Companies, EL; Yahoo's)")).toBe(`(The Estée Lauder Companies,${NB}EL; Yahoo's)`);
    expect(keepTogether("APR (278470.KS)")).toBe(`APR${NB}(278470.KS)`);
    // Not a ticker: an HS line, a decimal, a word that starts with EL.
    expect(keepTogether("under 3304.99.9000 and ELF 2.5")).toBe("under 3304.99.9000 and ELF 2.5");
  });

  it("holds a pair 'a → b' as one unit", () => {
    expect(keepTogether(", median best rank #62 → #76.")).toBe(`, median best rank #62${NB}→${NB}#76.`);
    expect(keepTogether("banked 26 Jul → 22 Oct · 1,234 market-days read")).toBe(`banked 26${NB}Jul${NB}→${NB}22${NB}Oct${NB}· 1,234 market-days read`);
  });

  it("holds '≥' and '≤' to their number", () => {
    expect(keepTogether("≥ 12 slots, ≤ 45%")).toBe(`≥${NB}12 slots, ≤${NB}45%`);
    expect(keepTogether("≥12")).toBe("≥12");
  });

  it("reads its neighbours' text as context, and changes only its own", () => {
    expect(keepTogether("for ", "so their slots count ", "002790.KS.")).toBe(`for${NB}`);
    expect(keepTogether(" · biggest", "climbing", "")).toBe(`${NB}· biggest`);
    expect(keepTogether("Oct", "8 ", "")).toBe("Oct");
    expect(keepTogether("8 ", "", "Oct")).toBe(`8${NB}`);
    // A line edge before it: nothing to hold to.
    expect(keepTogether(" · x", "\n", "")).toBe(" · x");
  });

  it("never changes a word: every source string, with the no-break characters read as plain, is itself, position for position", () => {
    const sources = [
      ...ABOUT_THE_DATA.flatMap((s) => [s.name, s.feeds, s.measures, ...(s.readings ?? []), s.cadence, ...s.limits, ...s.leavesOut, s.notice ?? ""]),
      K_BRAND_DEFINITION,
      RANK_DEFINITION,
      SLOT_DEFINITION,
      SLOT_CHANGE_CAVEAT,
      snapshotLine("07:00 KST"),
      ...KBEAUTY_COMPANIES.flatMap((c) => [c.channelNote ?? "", c.nameEn]),
    ];
    let held = 0;
    for (const s of sources) {
      const out = keepTogether(s);
      expect(out.length).toBe(s.length);
      expect(plain(out)).toBe(plain(s));
      if (out !== s) held++;
    }
    // And it does hold something across them: the Amazon entry alone names "21 Oct 2026", "K-brand" and "top-10".
    expect(held).toBeGreaterThan(10);
    const amazon = ABOUT_THE_DATA.find((s) => s.id === "amazon")!;
    expect(amazon.limits.map((l) => keepTogether(l))).toContain(
      `Amazon sometimes answers the collector with its automated-access check, or with a short or empty page${NB}— most often in Japan, often in France and Germany, and in the UK too, read on 22 of the 30 days to 21${NB}Oct${NB}2026 on Beauty (24 on Facial skin care); the gaps are under Cadence and lag.`,
    );
  });

  it("knows every letter ticker the map gives, so none is left loose", () => {
    const letters = [...new Set(KBEAUTY_COMPANIES.map((c) => c.ticker).filter((t): t is string => !!t && !/^\d/.test(t)))];
    expect([...letters].sort()).toEqual([...LETTER_TICKERS].sort());
    for (const c of KBEAUTY_COMPANIES.filter((x) => x.ticker)) expect(keepTogether(`for ${c.ticker}`), c.nameEn).toBe(`for${NB}${c.ticker}`);
  });
});

describe("keepTogetherIn — the rules over a rendered tree", () => {
  const html = (n: ReactNode) => renderToStaticMarkup(createElement(Fragment, null, n));
  const Opaque = ({ children }: { children?: ReactNode }) => createElement("i", null, "own text 8 Oct", children);

  it("holds text across text nodes and inline elements, as one string would", () => {
    // "for {ticker}": two text nodes; "8 Oct → 9 Oct ·" then a span.
    expect(html(keepTogetherIn(createElement("p", null, "so their slots count for ", "002790.KS", ".")))).toBe(`<p>so their slots count for${NB}002790.KS.</p>`);
    expect(html(keepTogetherIn(createElement("p", null, "Germany", " ", createElement("span", null, "· ", "21 Oct"))))).toBe(`<p>Germany${NB}<span>·${" "}21${NB}Oct</span></p>`);
    expect(html(keepTogetherIn(createElement("p", null, createElement("b", null, "8"), " Oct")))).toBe(`<p><b>8</b>${NB}Oct</p>`);
  });

  it("stops at a block: text inside one never holds to text outside it", () => {
    expect(html(keepTogetherIn(createElement("div", null, "climbing ", createElement("span", { className: "block" }, "· x"))))).toBe('<div>climbing <span class="block">· x</span></div>');
    expect(html(keepTogetherIn(createElement("div", null, "climbing ", createElement("p", null, "— x"))))).toBe("<div>climbing <p>— x</p></div>");
  });

  it("walks a component's children but not its own output, and holds a space to it as to a word", () => {
    const out = html(keepTogetherIn(createElement("p", null, createElement(Opaque, null, "K-brands · 8 Oct"), " — then")));
    expect(out).toBe(`<p><i>own text 8 Oct${"K" + HY}brands${NB}· 8${NB}Oct</i>${NB}— then</p>`);
  });

  it("keeps every child in its place with its key, and returns what it did not change as it was", () => {
    const list = [createElement("li", { key: "a" }, "Germany · 8 Oct"), createElement("li", { key: "b" }, "US")];
    const ul = keepTogetherIn(createElement("ul", null, list)) as ReactElement<{ children: ReactElement[] }>;
    expect(isValidElement(ul)).toBe(true);
    expect(Array.isArray(ul.props.children)).toBe(true);
    expect(ul.props.children.map((c) => c.key)).toEqual(["a", "b"]);
    expect(ul.props.children[1]).toBe(list[1]);
    const untouched = createElement("p", null, "nothing to hold");
    expect(keepTogetherIn(untouched)).toBe(untouched);
    // Nulls and booleans keep their places: a conditional child never shifts the ones after it.
    const p = keepTogetherIn(createElement("p", null, false, null, "8 Oct", createElement("b", { key: "k" }, " x"))) as ReactElement<{ children: ReactNode[] }>;
    expect(p.props.children.length).toBe(4);
    expect(p.props.children[2]).toBe(`8${NB}Oct`);
  });

  it("leaves code and SVG alone, and is a wrapper as well as a call", () => {
    expect(html(keepTogetherIn(createElement("code", null, "8 Oct")))).toBe("<code>8 Oct</code>");
    expect(html(createElement(KeepTogether, null, createElement("p", null, "top-10 days to 21 Oct")))).toBe(`<p>top${HY}10 days to 21${NB}Oct</p>`);
  });
});

/* ── at the render points ─────────────────────────────────────────── */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ShelfGallery } from "@/components/kbeauty/ShelfGallery";
import { RankArrows } from "@/components/kbeauty/RankArrows";
import { ShelfConcentration } from "@/components/kbeauty/ShelfConcentration";
import { TurnoverTerm } from "@/components/kbeauty/ReferenceLinks";
import type { ShelfCapture, ShelfSlot } from "../shelf";
import { L, ledgerOf } from "./shelfFixtures";

describe("the Amazon prose as rendered holds its breaks", () => {
  const render = (el: ReactElement) => renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, el));
  const ladder = (date: string, place: Record<number, ShelfSlot>): ShelfCapture => ({
    marketplace: "DE",
    node: "beauty",
    date,
    expectedSlots: 100,
    slots: Array.from({ length: 100 }, (_, i) => place[i + 1] ?? { rank: i + 1, asin: `F${String(i).padStart(4, "0")}`, title: `Filler product ${i}` }),
  });
  const anua = (rank: number): ShelfSlot => ({ rank, asin: "B0ANUA0001", brand: "Anua", title: "Anua Heartleaf 77% Soothing Toner" });

  it("Today: the rail's floors, the header's list and date, and the snapshot line", () => {
    const html = render(createElement(ShelfGallery, { captures: { DE: ladder("2026-10-21", { 7: anua(7) }) }, priors: { DE: ladder("2026-10-20", { 17: anua(17) }) } }));
    expect(html).toContain(`≥1 K${HY}brands${NB}· ≥1 listings in 1 market`);
    expect(html).toContain(`K${HY}brand listings in the Amazon Best Sellers top${NB}100`);
    expect(html).toContain(`DE 21${NB}Oct`);
    expect(html).toContain(`(days present, top${HY}10 listing-days) is in Shelf${NB}· History.`);
    expect(html).toContain(`Beauty${NB}· top${NB}100${NB}· <span class="whitespace-nowrap">DE 21${NB}Oct</span>`);
    // Not the listing itself: an Amazon title is not the board's prose, and is printed as read.
    expect(html).toContain("Anua Heartleaf 77% Soothing Toner");
  });

  it("Movement: the pair's dates and the rail's floors", () => {
    const html = render(createElement(RankArrows, { captures: { DE: ladder("2026-10-21", { 7: anua(7) }) }, priors: { DE: ladder("2026-10-20", { 17: anua(17) }) } }));
    expect(html).toContain(`20${NB}Oct${NB}→${NB}21${NB}Oct`);
    expect(html).toContain(`<b class="text-text">#1${NB}→${NB}#100</b> track`);
    expect(html).toContain(`≥1 K${HY}brands${NB}· ≥1 moves`);
  });

  it("Who holds: its header's floor sentence, each window's dates, and its limit", () => {
    const H = ledgerOf("2026-08-01", "2026-09-29", { US: () => ({ place: { 3: L("AN1", "Anua toner"), 5: L("MC1", "medicube cream") } }) });
    const html = render(createElement(ShelfConcentration, { data: H }));
    expect(html).toContain(`Every K${HY}brand, owner, slot and listing count is a floor${NB}(≥).`);
    expect(html).toContain(`23–29${NB}Sep`);
    expect(html).toContain(`vs 16–22${NB}Sep`);
    expect(html).toContain(`one Amazon Best Sellers top${HY}100 list, read once a day${NB}— not a share of sales`);
    // No hyphen of another word turns: "slot-days", "K-beauty" print as written.
    expect(html).toContain("Who holds the K-beauty shelf");
    expect(html).toMatch(/K‑brand<\/span> <span class="whitespace-nowrap">slot-days/);
  });

  it("a turnover clause holds its date wherever it is printed", () => {
    const html = renderToStaticMarkup(createElement(TurnoverTerm, { text: "The 30-day share spans the market-wide turnover of 8 Oct." }));
    expect(html).toBe(`The 30-day share spans the market-wide turnover of 8${NB}Oct.`);
  });
});
