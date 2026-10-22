import fs from "node:fs";
import path from "node:path";
import { createElement, Fragment, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExposureTicker } from "@/components/kbeauty/ExposureTicker";
import { OwnerTag } from "@/components/kbeauty/OwnerTag";
import { CompanyName } from "@/components/kbeauty/ReferenceLinks";
import { Legend, TrackListView } from "@/components/kbeauty/ShelfTrackRecord";
import { EXPRESSION_CHIP } from "../signal";
import type { OwnerChip } from "../trackRecord";
import { salePayload } from "./trackFixtures";

/**
 * Shelf · Track record as rendered (react-dom/server over a real fold of a
 * hand-built read): one turnover sentence for the glance and one for the
 * lane, every K figure a floor, no arrow, no "place", no signal hue; the
 * colour pin over the source (T13); and OwnerTag, extracted from the Shelf
 * lede, rendering the lede's markup unchanged.
 */
const COMPONENTS = path.resolve(__dirname, "../../../components/kbeauty");
const src = (f: string) => fs.readFileSync(path.join(COMPONENTS, f), "utf8");
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/ /g, " ");
const count = (s: string, sub: string) => s.split(sub).length - 1;

describe("the rendered view", () => {
  const p = salePayload();
  const html = renderToStaticMarkup(createElement(TrackListView, { data: p }));
  const plain = text(html);

  it("prints the glance's turnover sentence once, and the lane's once, under its heading", () => {
    expect(count(plain, "The track records in the US, the UK, France and Spain span the market-wide turnover of 8 Oct.")).toBe(1);
    expect(count(html, 'data-turnover="lane"')).toBe(1);
    expect(count(plain, "The track record spans the market-wide turnover of 8 Oct.")).toBe(1);
    // The lane's sentence sits under its heading, above the tiles.
    const lane = plain.indexOf("US · Beauty");
    expect(lane).toBeGreaterThan(-1);
    expect(plain.indexOf("The track record spans", lane)).toBeLessThan(plain.indexOf("of the latest top 10 are also in the track-record top 10", lane));
  });

  it("prints every K figure as a floor (≥), or a bare zero, and leaves a gated cell empty", () => {
    const cells = [...html.matchAll(/<td[^>]*data-k-figure=""[^>]*>([^<]*)<\/td>/g)].map((m) => m[1].replace(/ /g, " "));
    expect(cells.length).toBeGreaterThan(20);
    for (const c of cells) expect(c === "" || c === "0" || c === "0%" || c.startsWith("≥"), c).toBe(true);
  });

  it("carries no arrow, no 'place', no first-seen date and no signal hue", () => {
    expect(plain).not.toContain("→");
    expect(plain).not.toMatch(/\bplaces?\b/);
    expect(plain).not.toMatch(/first seen|\btoday\b|30-day/i);
    expect(html).not.toMatch(/\b(?:text|bg|border)-(?:caution|up|down)\b|teal/);
    // Blue only for an owner you can buy: a ticker (ExposureTicker) or an ownership chip (EXPRESSION_CHIP).
    for (const m of html.matchAll(/<span class="([^"]*tradable[^"]*)"[^>]*>([^<]*)</g)) {
      const chip = Object.values(EXPRESSION_CHIP).some((c) => m[1].includes(c.cls));
      expect(chip || /^\d{6}\.K[SQ]$|^EL$/.test(m[2]), m[0]).toBe(true);
    }
  });

  it("draws every class as the one neutral glyph, named for a screen reader, never a unicode circle", () => {
    expect(html).not.toMatch(/[●◐○]/);
    expect(html).toMatch(/<svg[^>]*role="img"[^>]*aria-label="Stayer: on 30 of 30 reads"/);
    expect(html).toMatch(/<svg[^>]*role="img"[^>]*aria-label="Regular: on 14 of 30 reads"/);
    expect(count(html, "<svg")).toBeGreaterThan(20);
  });

  it("draws the legend's glyphs as decoration: its text already begins with the class word, so a screen reader reads it once", () => {
    const legend = renderToStaticMarkup(createElement(Legend));
    expect(count(legend, "<svg")).toBe(3);
    expect(count(legend, 'aria-hidden="true"')).toBe(3);
    expect(legend).not.toMatch(/role="img"|aria-label=|<title>/);
    const words = text(legend);
    for (const w of ["Stayer · in the top 100", "Regular · 40%", "Occasional · under 40%"]) expect(count(words, w)).toBe(1);
  });

  it("names an untitled listing by its ASIN, and marks a K-brand row by its brand and owner", () => {
    expect(plain).toContain("Untitled listing · UNTUS");
    expect(plain).toMatch(/medicube · APR Corp 278470\.KS — medicube Zero Pore Pad/);
  });

  /** The brand table's markup: from its heading to the end of its table. */
  const brandTable = (h: string) => {
    const at = h.indexOf("largest share of rank points");
    return h.slice(at, h.indexOf("</table>", at));
  };

  it("keeps a brand named while its figures scroll on a phone: one sticky cell, the owner stacked under it below sm", () => {
    const t = brandTable(html);
    expect(plain).toContain("The 3 K-brands with the largest share of rank points");
    const rows = [...t.matchAll(/<tr class="border-b border-border\/50[^"]*">([\s\S]*?)<\/tr>/g)].map((m) => m[1]);
    expect(rows.length).toBe(3);
    for (const r of rows) {
      // The first cell sticks to the left edge of the scroll box, on the panel's own background.
      expect(r).toMatch(/^<th scope="row" class="sticky left-0 z-10 bg-panel /);
      // Below sm the Owner and class columns are hidden, their content in the brand's own cell.
      expect(r).toMatch(/<td class="hidden [^"]*sm:table-cell">/);
    }
    expect(rows[0]).toMatch(/<span class="block text-label font-normal sm:hidden"><span class="block">.*APR Corp.*<\/span><span class="block">.*278470\.KS/);
    expect(t).toMatch(/<table class="w-full border-collapse text-left text-data sm:min-w-\[420px\]">/);
    // A brand's glyph is named with its counts.
    expect(t).toMatch(/aria-label="Stayer: on 30 of 30 reads with any of its listings in the top 100"/);
  });

  it("draws the brand table's part columns only where the slots row prints them", () => {
    const us = p.lanes.find((l) => l.market === "US")!;
    const shareOnly = { ...us, k: { ...us.k, showParts: { share: true, mean: false }, brands: us.k.brands.map((b) => ({ ...b, parts: b.parts.map(() => null) })) } };
    const h = renderToStaticMarkup(createElement(TrackListView, { data: { ...p, lanes: [shareOnly, ...p.lanes.filter((l) => l !== us)] } }));
    const t = brandTable(h);
    // One share column — the 30 days — and one figure a brand, no blank column under a date.
    expect(text(t)).not.toMatch(/before 8 Oct|from 8 Oct/);
    expect(text(t)).toContain("30 days · 30 reads");
    const cells = [...t.matchAll(/<td[^>]*data-k-figure=""[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);
    expect(cells).toHaveLength(us.k.brands.length);
    for (const c of cells) expect(c).toMatch(/^≥/);
    // The parts table keeps its halves: the share row prints them.
    expect(text(h)).toContain("Read in two halves at the market-wide turnover of 8 Oct");
  });

  it("marks the selected market's glance row as the current one (a plain table row has no selected state)", () => {
    const rows = [...html.matchAll(/<tr tabindex="0"[^>]*>/g)].map((m) => m[0]);
    expect(rows).toHaveLength(p.lanes.length);
    expect(rows.filter((r) => r.includes('aria-current="true"'))).toHaveLength(1);
    expect(html).not.toContain("aria-selected");
  });

  it("gives a K-brand listing's title its own lines below sm, so a long brand and owner never clamp it away", () => {
    // From sm the brand, owner and title run on in two clamped lines; below sm the brand and owner head a column and the
    // title clamps to two lines of its own under them. A non-K title clamps alone.
    const k = [...html.matchAll(/<span class="min-w-0 max-sm:flex max-sm:flex-col sm:line-clamp-2" data-name="k">([\s\S]*?)<\/li>/g)].map((m) => m[1]);
    expect(k.length).toBeGreaterThan(0);
    // The dash before the title is drawn from sm only: below sm the title starts its own line (no dash left alone there).
    for (const n of k) expect(n).toMatch(/^<span>[\s\S]*?<span class="max-sm:hidden">\s*—\s*<\/span><\/span><span class="max-sm:line-clamp-2"><span class="text-text-dim">/);
    expect(html).toContain('<span class="line-clamp-2 min-w-0"><span class="text-text-dim">Untitled listing · UNTUS</span></span>');
  });

  it("keeps the brand table's share figures apart below sm: 6px of their own on the left, none on the right", () => {
    const cells = [...brandTable(html).matchAll(/<td data-k-figure="" class="([^"]*)"/g)].map((m) => m[1]);
    expect(cells.length).toBeGreaterThan(0);
    for (const c of cells) expect(c).toMatch(/\bpl-1\.5 pr-0 /);
  });

  it("gives the glance's sticky column an edge where it scrolls, and its group row a sticky first cell", () => {
    const edge = "max-lg:after:absolute max-lg:after:inset-y-0 max-lg:after:right-0 max-lg:after:w-px max-lg:after:bg-border max-lg:after:content-[&#x27;&#x27;]";
    expect(html).toContain(`<tr class="text-micro uppercase tracking-wider text-text-faint"><th class="sticky left-0 z-10 bg-panel ${edge}"></th><th colSpan="6"></th><th colSpan="3" scope="colgroup" class="whitespace-nowrap `);
    // The group row's first cell, the Market head and every market's cell.
    expect(count(html, edge)).toBe(2 + p.lanes.length);
  });
});

describe("the view's layout and its words, over the source", () => {
  const view = src("ShelfTrackRecord.tsx");
  it("sets the K card's parts and brand tables side by side from xl only, so the brand table fits its box from lg to xl", () => {
    const card = view.slice(view.indexOf("function KCard("));
    expect(card).toContain('<div className="mt-2 grid gap-4 xl:grid-cols-2">');
    expect(card).not.toContain("lg:grid-cols-2");
  });
  it("prints no word of its own: every visible or accessible string comes from trackRecordText, which the lint reads", () => {
    // The development-only setup note (never in production) is the one exception.
    const prod = view.replace(/\{process\.env\.NODE_ENV !== "production"[\s\S]*?\)\}/, "");
    expect(prod).not.toMatch(/>\s*[A-Za-z][A-Za-z ]*\s*</);
    expect(prod).not.toMatch(/\b(?:aria-label|label|title)="[A-Za-z]/);
    expect(prod).not.toMatch(/\{" — "\}\s*\{LEGEND|<\/b> — \{LEGEND/);
  });
});

describe("T13 — the colour pin, over the source", () => {
  const view = src("ShelfTrackRecord.tsx");
  it("uses no caution, movement or teal class, and blue only through OwnerTag", () => {
    expect(view).not.toMatch(/caution|\b(?:text|bg|border|fill|stroke)-(?:up|down)\b|teal/);
    expect(view).not.toMatch(/tradable/);
  });
  it("draws the legend and the rows with the same ClassGlyph", () => {
    const fn = (name: string) => view.slice(view.indexOf(`function ${name}(`), view.indexOf("\n}\n", view.indexOf(`function ${name}(`)));
    expect(fn("Legend")).toContain("<ClassGlyph");
    expect(fn("Row")).toContain("<ClassGlyph");
    expect(view).not.toMatch(/[●◐○]/);
  });
  it("renders nothing for an owner whose parent is not established", () => {
    expect(renderToStaticMarkup(createElement(OwnerTag, { owner: { id: "unresolved-indie", name: "Parent not established", expression: "unresolved" } }))).toBe("");
  });
});

describe("OwnerTag renders the Shelf lede's owner markup, its chip held as one box", () => {
  /**
   * The lede's owner, as ShelfPanel rendered it on main 29c13ea (inline), with round 1's one change: an ownership chip
   * is one box whose label never breaks ("IPO" / "PENDING" drew as two dashed boxes at 390), held to the owner's name as
   * a ticker is; a chip that names the entity preparing to list is an inline block of its own, its label held.
   */
  function before(o: OwnerChip): ReactNode {
    const via = o.viaName ? { nameEn: o.viaName } : undefined;
    if (o.ticker)
      return createElement(
        "span",
        { className: "whitespace-nowrap" },
        createElement(CompanyName, { id: o.id, className: "text-text-dim", children: o.name }),
        " ",
        createElement(ExposureTicker, { ticker: o.ticker, via }),
      );
    const pending = o.pendingViaName;
    const chip = createElement(
      "span",
      {
        className: `${pending ? "inline-block max-w-full" : "whitespace-nowrap"} rounded-full border px-1 text-micro font-semibold tracking-wider ${EXPRESSION_CHIP[o.expression].cls}`,
        title: pending ? `${pending} is the entity preparing to list, not ${o.name}.` : EXPRESSION_CHIP[o.expression].title,
      },
      pending ? createElement("span", { className: "whitespace-nowrap" }, EXPRESSION_CHIP[o.expression].label) : EXPRESSION_CHIP[o.expression].label,
      pending && ` · via ${pending}`,
    );
    const name = createElement(CompanyName, { id: o.id, className: "text-text-dim", children: o.name });
    return pending ? createElement(Fragment, null, name, " ", chip) : createElement("span", { className: "whitespace-nowrap" }, name, " ", chip);
  }
  const owners: OwnerChip[] = [
    { id: "apr", name: "APR Corp", expression: "direct", ticker: "278470.KS" },
    { id: "cj-olive-young", name: "CJ Olive Young", expression: "direct", ticker: "001040.KS", viaName: "CJ Corp" },
    { id: "craver", name: "Craver Corporation", expression: "ipo_pending", pendingViaName: "GOODAI GLOBAL INC." },
    { id: "goodai-global", name: "GOODAI GLOBAL INC.", expression: "ipo_pending" },
    { id: "the-founders", name: "The Founders Inc.", expression: "none_private" },
    { id: "equity-co", name: "Equity Co", expression: "diluted", ticker: "278470.KS" },
  ];
  for (const o of owners)
    it(`${o.name} (${o.expression}${o.ticker ? `, ${o.ticker}` : ""})`, () => {
      expect(renderToStaticMarkup(createElement(OwnerTag, { owner: o }))).toBe(renderToStaticMarkup(createElement(Fragment, null, before(o))));
    });

  it("gives a chip's label no break opportunity, inline or stacked", () => {
    for (const o of owners.filter((x) => !x.ticker)) {
      for (const stacked of [false, true]) {
        const html = renderToStaticMarkup(createElement(OwnerTag, { owner: o, stacked }));
        const label = EXPRESSION_CHIP[o.expression].label;
        // The label sits inside an element that does not wrap: the chip itself, or (with a "via") its own span.
        const at = html.indexOf(`>${label}<`);
        expect(at, o.name).toBeGreaterThan(-1);
        const open = html.lastIndexOf("<span", at);
        expect(html.slice(open, at), `${o.name} ${stacked}`).toMatch(/whitespace-nowrap/);
      }
    }
  });

  it("stacks the owner's name over its ticker or chip for a narrow cell, one line each", () => {
    const html = renderToStaticMarkup(createElement(OwnerTag, { owner: owners[0], stacked: true }));
    expect(html).toMatch(/^<span class="block"><span class="text-text-dim">APR Corp<\/span><\/span><span class="block">.*278470\.KS.*<\/span>$/);
    const chip = renderToStaticMarkup(createElement(OwnerTag, { owner: owners[3], stacked: true }));
    expect(chip).toMatch(/^<span class="block"><span class="text-text-dim">GOODAI GLOBAL INC\.<\/span><\/span><span class="block"><span class="whitespace-nowrap rounded-full/);
  });
});
