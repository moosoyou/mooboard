import { createElement, Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { KeepTogether, LETTER_TICKERS, keepTogether, keepTogetherIn } from "../keepTogether";
import { ABOUT_THE_DATA } from "../aboutData";
import { K_BRAND_DEFINITION, RANK_DEFINITION, SLOT_CHANGE_CAVEAT, SLOT_DEFINITION, snapshotLine } from "../amazonTerms";
import { KBEAUTY_COMPANIES } from "../universe";

const NB = "\u00a0";
/** A unit no space can hold, as the tree walk sets it. */
const U = (s: string) => `<span class="whitespace-nowrap">${s}</span>`;
/** What a reader's eye sees: the no-break space as the plain one it stands for. */
const plain = (s: string) => s.replace(/\u00a0/g, " ");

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

  it("holds a date together: day and month, and month and year — and to the word before it, so it never sits alone on a line", () => {
    // "…market-wide turnover of" / "8 Oct.", "Amazon Spain · to" / "22 Oct", "from" / "Jul 2020.", "in" / "October 2024." stood alone.
    expect(keepTogether("the turnover of 8 Oct.")).toBe(`the turnover of${NB}8${NB}Oct.`);
    expect(keepTogether("Amazon Spain · to 22 Oct")).toBe(`Amazon Spain${NB}· to${NB}22${NB}Oct`);
    expect(keepTogether("its 12-month windows, from Jul 2020.")).toBe(`its 12-month windows, from${NB}Jul${NB}2020.`);
    expect(keepTogether("went private off HKEX in October 2024.")).toBe(`went private off HKEX in${NB}October${NB}2024.`);
    expect(keepTogether("to 21 Oct 2026 on Beauty")).toBe(`to${NB}21${NB}Oct${NB}2026 on Beauty`);
    expect(keepTogether("the 12 months to Aug 2025")).toBe(`the 12 months to${NB}Aug${NB}2025`);
    expect(keepTogether("as of the 20 Oct 2026 close")).toBe(`as of the${NB}20${NB}Oct${NB}2026 close`);
    // A range is held to the word before it as a date is; its own break, after the dash, is the tree walk's (a no-wrap span).
    expect(keepTogether("over 22 Sep–7 Oct")).toBe(`over${NB}22${NB}Sep–7${NB}Oct`);
    expect(keepTogether("8–14 Oct vs 15–21 Oct")).toBe(`8–14${NB}Oct vs${NB}15–21${NB}Oct`);
    expect(keepTogether("2024 or Jan–Jul 2025")).toBe(`2024 or${NB}Jan–Jul${NB}2025`);
    // A half-year or a quarter: "H1 2026 vs H1" / "2025", "₩767.5bn in" / "2Q26)." on the Companies driver card.
    expect(keepTogether("H1 2026 vs H1 2025")).toBe(`H1${NB}2026 vs${NB}H1${NB}2025`);
    expect(keepTogether("₩2.31tn in H1 2026), ₩767.5bn in 2Q26), 1H25 sales")).toBe(`₩2.31tn in${NB}H1${NB}2026), ₩767.5bn in${NB}2Q26), 1H25 sales`);
    expect(keepTogether("21 brands, 2022 to 2Q2026.")).toBe(`21 brands, 2022 to${NB}2Q2026.`);
    // After a mark, a bracket or a comma the break stays: "· 21 Oct", "– 5 Oct", "(2 May 2025", ", 30 September".
    expect(keepTogether("1 Sept, 30 September 2026, 4 June")).toBe(`1${NB}Sept, 30${NB}September${NB}2026, 4${NB}June`);
    expect(keepTogether("before 29 Aug 2025 (2 May 2025 for China)")).toBe(`before${NB}29${NB}Aug${NB}2025 (2${NB}May${NB}2025 for China)`);
    // Not a date: a count before a lower-case word, a year alone, a four-digit number before a month.
    expect(keepTogether("the 30 days to 21 Oct")).toBe(`the 30${NB}days to${NB}21${NB}Oct`);
    expect(keepTogether("2026 Oct")).toBe("2026 Oct");
    expect(keepTogether("in 2025, may rise")).toBe("in 2025, may rise");
    // An ISO date to the word before it: "2026-09-29" sat alone on a History line at 320.
    expect(keepTogether("none on KRX KIND through 2026-09-29")).toBe(`none on KRX KIND through${NB}2026-09-29`);
    expect(keepTogether("delisted — taken private 2024-10")).toBe(`delisted${NB}— taken private${NB}2024-10`);
  });

  it("never changes a hyphen: 'K-brand' and 'top-10' keep the ASCII one, so in-page search and a copied string still match them", () => {
    // U+2011 held them once; Chrome's find-in-page did not match "K-brand" typed with a keyboard hyphen, and a copy kept U+2011.
    for (const s of ["30 top-10 listing-days", "Top-30: K-brand slots", "≥12 K-brands, a K-brand's", "K-beauty, slot-days, market-wide, 7-day, top-ranked"]) {
      expect(keepTogether(s)).toBe(s);
    }
    expect(keepTogether(ABOUT_THE_DATA.map((s) => s.measures + s.limits.join(" ")).join(" "))).not.toMatch(/[\u2011\u2060]/);
    // "top 100" with a space is held too ("100" alone on a line at 320); "top listing" is not a number.
    expect(keepTogether("the Amazon Best Sellers top 100, its top listing")).toBe(`the Amazon Best Sellers top${NB}100, its top listing`);
  });

  it("holds a bare '%' to the word before it, so it never begins a line", () => {
    expect(keepTogether("(existing shares, per press), % and price undisclosed")).toBe(`(existing shares, per press),${NB}% and price undisclosed`);
    expect(keepTogether("≤ 25% residency")).toBe(`≤${NB}25% residency`);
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
    expect(keepTogether(", median best rank #62 → #76.")).toBe(`, median best rank${NB}#62${NB}→${NB}#76.`);
    expect(keepTogether("banked 26 Jul → 22 Oct · 1,234 market-days read")).toBe(`banked${NB}26${NB}Jul${NB}→${NB}22${NB}Oct${NB}· 1,234 market-days read`);
  });

  it("holds a count of reads as one unit, its ratio whole: '24 of 30 reads'", () => {
    // Shelf · Track record's row lines broke "on 24 of 30" / "reads" and "top 10 on 23 of 30" / "reads · median #8" at 320,
    // then (round 3) "on 24" / "of 30 reads": the break now falls before the count.
    expect(keepTogether("track record #14 · on 24 of 30 reads")).toBe(`track record${NB}#14${NB}· on 24${NB}of${NB}30${NB}reads`);
    expect(keepTogether("latest #9 · top 10 on 23 of 30 reads · median #8")).toBe(`latest${NB}#9${NB}· top${NB}10 on 23${NB}of${NB}30${NB}reads${NB}· median${NB}#8`);
    expect(keepTogether("— on 1 of 21 reads")).toBe(`— on 1${NB}of${NB}21${NB}reads`);
    expect(keepTogether("on 1,204 of 1,500 reads")).toBe(`on 1,204${NB}of${NB}1,500${NB}reads`);
    // A ratio of ranks or of days is one unit as well: the page's Read definition broke "at least 95 of 100" / "ranks" at 320.
    expect(keepTogether("at least 95 of 100 ranks, no rank repeated")).toBe(`at least 95${NB}of${NB}100${NB}ranks, no rank repeated`);
    expect(keepTogether("read on 5 of 7 days")).toBe(`read on 5${NB}of${NB}7${NB}days`);
    // Not a ratio: "of the 30 days" (its count is still held to "days", rule 9).
    expect(keepTogether("read on 22 of the 30 days")).toBe(`read on 22 of the 30${NB}days`);
  });

  it("holds a bare count to 'reads' or 'days', and 'last' to its count, so neither word sits alone on a line", () => {
    // At 1024 the Track record's spiker rows broke "… first held a slot within the last 7" / "reads".
    expect(keepTogether("— on 1 of 21 reads · first held a slot within the last 7 reads")).toBe(`— on 1${NB}of${NB}21${NB}reads${NB}· first held a slot within the last${NB}7${NB}reads`);
    expect(keepTogether("in its last 30 days")).toBe(`in its last${NB}30${NB}days`);
    expect(keepTogether("before 8 Oct · 15 reads")).toBe(`before${NB}8${NB}Oct${NB}· 15${NB}reads`);
    // At 320 the tile, the record heading and the glance's sub-header broke "in the 30" / "days" (and "in 30" / "days"); at
    // 390 the lede broke "the last 30" / "days of reads"; the page's S5 broke "that week's 7" / "days)".
    expect(keepTogether("Track record · 30 reads in the 30 days to 21 Oct")).toBe(`Track record${NB}· 30${NB}reads in the 30${NB}days to${NB}21${NB}Oct`);
    expect(keepTogether("different listings reached the top 10 in the 30 days")).toBe(`different listings reached the top${NB}10 in the 30${NB}days`);
    expect(keepTogether("the track record is the last 30 days of reads")).toBe(`the track record is the last${NB}30${NB}days of reads`);
    expect(keepTogether("different, in 30 days")).toBe(`different, in 30${NB}days`);
    expect(keepTogether("that week's 7 days)")).toBe(`that week's 7${NB}days)`);
    expect(keepTogether("1 day, 180 days")).toBe(`1${NB}day, 180${NB}days`);
    // Not a count of days: "30-day", "market-days", "daylight".
    expect(keepTogether("a 30-day change, 1,234 market-days, 5 daylight")).toBe("a 30-day change, 1,234 market-days, 5 daylight");
    expect(keepTogether("1 read, 1,204 reads")).toBe(`1${NB}read, 1,204${NB}reads`);
    // Not a count: "reader", "already".
    expect(keepTogether("5 readers, already 3 ready")).toBe("5 readers, already 3 ready");
  });

  it("holds a rank '#n' to the word that names it", () => {
    // At 1024 "#5" sat alone under "… top 10 on 20 of 21 reads · median".
    expect(keepTogether("latest #14 · top 10 on 20 of 30 reads · median #4.5")).toBe(`latest${NB}#14${NB}· top${NB}10 on 20${NB}of${NB}30${NB}reads${NB}· median${NB}#4.5`);
    expect(keepTogether("track record #6")).toBe(`track record${NB}#6`);
    // Not a rank: "#" after a mark or a digit, or before a letter.
    expect(keepTogether("· #6, 3 #4, the #top")).toBe("· #6, 3 #4, the #top");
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
      `Amazon sometimes answers the collector with its automated-access check, or with a short or empty page${NB}— most often in Japan, often in France and Germany, and in the UK too, read on 22 of the 30${NB}days to${NB}21${NB}Oct${NB}2026 on Beauty (24 on Facial skin care); the gaps are under Cadence and lag.`,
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
    expect(out).toBe(`<p><i>own text 8 Oct${U("K-brands")}${NB}· 8${NB}Oct</i>${NB}— then</p>`);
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
    // "top-10 days" is one term: rule 9 holds its count to "days" after the unit's span.
    expect(html(createElement(KeepTogether, null, createElement("p", null, "top-10 days to 21 Oct")))).toBe(`<p>${U("top-10")}${NB}days to${NB}21${NB}Oct</p>`);
  });

  it("sets a unit no space can hold in a no-wrap span, its characters as written", () => {
    // "K-" / "brands", "top-" / "30" and "22 Sep–" / "7 Oct" each broke in Chrome; a span holds them with the ASCII hyphen kept.
    expect(html(keepTogetherIn(createElement("p", null, "≥18 K-brands · the top-30 on 8 Oct")))).toBe(`<p>≥18 ${U("K-brands")}${NB}· the ${U("top-30")} on${NB}8${NB}Oct</p>`);
    expect(html(keepTogetherIn(createElement("p", null, "than over 22 Sep–7 Oct in the US")))).toBe(`<p>than over${NB}${U(`22${NB}Sep–7${NB}Oct`)} in the US</p>`);
    expect(html(keepTogetherIn(createElement("p", null, "8–14 Oct, or Jan–Jul 2025")))).toBe(`<p>${U(`8–14${NB}Oct`)}, or${NB}${U(`Jan–Jul${NB}2025`)}</p>`);
    // An ISO date breaks at its hyphens in Chrome: "KIND through 2026-09-" / "29" in a narrow History cell at 320.
    expect(html(keepTogetherIn(createElement("p", null, "none on KRX KIND through 2026-09-29")))).toBe(`<p>none on KRX KIND through${NB}${U("2026-09-29")}</p>`);
    expect(html(keepTogetherIn(createElement("p", null, "HS 3304.99.9000, 2004–2011, 2022-2025")))).toBe("<p>HS 3304.99.9000, 2004–2011, 2022-2025</p>");
    // Read as text, nothing is added: the hyphen a reader searches for is the one on the page (a no-break space reads as one).
    const text = html(keepTogetherIn(createElement("p", null, "a K-brand, its top-10 days"))).replace(/<[^>]+>/g, "");
    expect(plain(text)).toBe("a K-brand, its top-10 days");
    // A plain string goes in, and comes out a string where it holds no unit.
    expect(keepTogetherIn("the turnover of 8 Oct.")).toBe(`the turnover of${NB}8${NB}Oct.`);
    expect(html(keepTogetherIn("K-brand slots"))).toBe(`${U("K-brand")} slots`);
  });

  it("adds no span where an ancestor already keeps its text on one line", () => {
    expect(html(keepTogetherIn(createElement("p", null, "of ", createElement("span", { className: "whitespace-nowrap" }, "K-brand"), " slots")))).toBe(
      `<p>of ${U("K-brand")} slots</p>`,
    );
    expect(html(keepTogetherIn(createElement("span", { className: "block truncate" }, "K-brands")))).toBe('<span class="block truncate">K-brands</span>');
  });

  it("leaves screen-reader-only text as written: it never wraps on screen", () => {
    const el = createElement("p", null, createElement("caption", { className: "sr-only" }, "K-brands on 8 Oct"), "K-brands");
    expect(html(keepTogetherIn(el))).toBe(`<p><caption class="sr-only">K-brands on 8 Oct</caption>${U("K-brands")}</p>`);
  });

  it("keys a unit's fragment where its text sits in an array, and not where JSX placed it", () => {
    const list = keepTogetherIn(["K-brands", createElement("b", { key: "x" }, "x"), "top-10"]) as ReactElement[];
    expect(list.map((c) => c.key)).toEqual(["kt:0", "x", "kt:2"]);
    const p = keepTogetherIn(createElement("p", null, "a ", "K-brand")) as ReactElement<{ children: ReactElement[] }>;
    expect(p.props.children[1].key).toBeNull();
  });
});

/* ── at the render points ─────────────────────────────────────────── */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ShelfGallery } from "@/components/kbeauty/ShelfGallery";
import { RankArrows } from "@/components/kbeauty/RankArrows";
import { ShelfConcentration } from "@/components/kbeauty/ShelfConcentration";
import { TurnoverTerm } from "@/components/kbeauty/ReferenceLinks";
import { OwnerTag } from "@/components/kbeauty/OwnerTag";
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
    expect(html).toContain(`≥1 ${U("K-brands")}${NB}· ≥1 listings in 1 market`);
    expect(html).toContain(`${U("K-brand")} listings in the Amazon Best Sellers top${NB}100`);
    expect(html).toContain(`DE${NB}21${NB}Oct`);
    expect(html).toContain(`(how often each listing held a slot over the last${NB}30${NB}days of reads, and how high) is in Shelf${NB}·${NB}Track record.`);
    expect(html).toContain(`Beauty${NB}· top${NB}100${NB}· <span class="whitespace-nowrap">DE${NB}21${NB}Oct</span>`);
    // Not the listing itself: an Amazon title is not the board's prose, and is printed as read.
    expect(html).toContain("Anua Heartleaf 77% Soothing Toner");
  });

  it("Movement: the pair's dates and the rail's floors", () => {
    const html = render(createElement(RankArrows, { captures: { DE: ladder("2026-10-21", { 7: anua(7) }) }, priors: { DE: ladder("2026-10-20", { 17: anua(17) }) } }));
    expect(html).toContain(`20${NB}Oct${NB}→${NB}21${NB}Oct`);
    expect(html).toContain(`<b class="text-text">#1${NB}→${NB}#100</b> track`);
    expect(html).toContain(`≥1 ${U("K-brands")}${NB}· ≥1 moves`);
  });

  it("Who holds: its header's floor sentence, each window's dates, and its limit", () => {
    const H = ledgerOf("2026-08-01", "2026-09-29", { US: () => ({ place: { 3: L("AN1", "Anua toner"), 5: L("MC1", "medicube cream") } }) });
    const html = render(createElement(ShelfConcentration, { data: H }));
    expect(html).toContain(`Every ${U("K-brand")}, owner, slot and listing count is a floor${NB}(≥).`);
    // In a no-wrap cell already: no span of its own.
    expect(html).toContain(`whitespace-nowrap text-micro font-normal text-text-faint block">23–29${NB}Sep</span>`);
    expect(html).toContain(`vs${NB}${U(`16–22${NB}Sep`)}`);
    expect(html).toContain(`one Amazon Best Sellers ${U("top-100")} list, read once a day${NB}— not a share of sales`);
    // No hyphen of another word turns: "slot-days", "K-beauty" print as written.
    expect(html).toContain("Who holds the K-beauty shelf");
    // A hand-held no-wrap span gets no second one inside it.
    expect(html).toMatch(/<span class="whitespace-nowrap">K-brand<\/span> <span class="whitespace-nowrap">slot-days/);
    expect(html).not.toContain('<span class="whitespace-nowrap"><span class="whitespace-nowrap">');
    // No non-breaking hyphen anywhere on the view: "K-brand" is found by in-page search as typed.
    expect(html).not.toMatch(/\u2011/);
  });

  it("Today: a rail name whose only break is before its number stays on one line ('Centellian' / '24' read as a count)", () => {
    const c24 = (rank: number): ShelfSlot => ({ rank, asin: "B0C24C0001", brand: "Centellian 24", title: "Centellian 24 Madeca Cream" });
    const html = render(createElement(ShelfGallery, { captures: { DE: ladder("2026-10-21", { 4: c24(4), 7: anua(7) }) }, priors: { DE: ladder("2026-10-20", {}) } }));
    expect(html).toContain('<span class="block text-data font-semibold text-text truncate" title="Centellian 24">Centellian 24</span>');
    expect(html).toContain('<span class="block text-data font-semibold text-text line-clamp-2 break-words">Anua</span>');
  });

  it("an owner's name and its ticker share one no-wrap span wherever the ticker is a component's own text or a button", () => {
    const src = (f: string) => fs.readFileSync(path.join(process.cwd(), "components/kbeauty", f), "utf8");
    // The Shelf lede: "APR Corp" / "278470.KS · biggest single climb" at 390 — through OwnerTag, which Shelf · Track record's rows share.
    expect(src("ShelfPanel.tsx")).toMatch(/\{" — "\}[\s\S]{0,200}<OwnerTag owner=\{\{ id: res\.company\.id, name: res\.company\.nameEn/);
    // OwnerTag, as it renders: the name and the ticker (and a group's "via") inside one no-wrap span.
    const tag = renderToStaticMarkup(createElement(OwnerTag, { owner: { id: "cj-olive-young", name: "CJ Olive Young", expression: "direct", ticker: "001040.KS", viaName: "CJ Corp" } }));
    expect(tag).toMatch(/^<span class="whitespace-nowrap"><span class="text-text-dim">CJ Olive Young<\/span> <span class="whitespace-nowrap text-text-faint ">via CJ Corp<\/span> <span class="num whitespace-nowrap text-tradable ">001040\.KS<\/span><\/span>$/);
    // The profile's owner chain ("rolls into CJ Corp" / "001040.KS — 51.2% held" at 320) and the Companies-tab row's.
    expect(src("ReferenceDrawer.tsx")).toMatch(/<span className="whitespace-nowrap">\s*<CompanyName id=\{s\.company\.id\}[^>]*>\s*\{s\.company\.nameEn\}\s*<\/CompanyName>\s*\{s\.company\.ticker && \(\s*<>\s*\{" "\}\s*<TickerButton /);
    expect(src("UniverseRows.tsx")).toMatch(/<span className="whitespace-nowrap">\s*<CompanyName id=\{up\.id\}>\{up\.nameEn\}<\/CompanyName>\s*\{up\.ticker && \(\s*<>\s*\{" "\}\s*<TickerButton /);
  });

  it("Korea's share and the Companies card hold their prose where it is rendered", () => {
    const src = (f: string) => fs.readFileSync(path.join(process.cwd(), "components/kbeauty", f), "utf8");
    const body = (s: string, fn: string) => s.slice(s.indexOf(`function ${fn}(`), s.indexOf("\n}\n", s.indexOf(`function ${fn}(`)));
    const imports = src("ImportSharePanel.tsx");
    for (const fn of ["MarketBlock", "ImportMethod"]) expect(body(imports, fn), fn).toMatch(/\n  return keepTogetherIn\(/);
    expect(body(imports, "BlockRows")).toContain("{fell && keepTogetherIn(");
    const companies = src("CompaniesPanel.tsx");
    for (const fn of ["DriverCard", "Identity", "StockDetail"]) expect(body(companies, fn), fn).toMatch(/\n  return keepTogetherIn\(/);
    expect(body(companies, "Section")).toContain("{keepTogetherIn(title)}");
  });

  it("a turnover clause holds its date wherever it is printed", () => {
    const html = renderToStaticMarkup(createElement(TurnoverTerm, { text: "The 30-day share spans the market-wide turnover of 8 Oct." }));
    expect(html).toBe(`The 30-day share spans the market-wide turnover of${NB}8${NB}Oct.`);
  });
});
