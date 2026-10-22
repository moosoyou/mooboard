import fs from "node:fs";
import path from "node:path";
import { createElement, Fragment, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ExposureTicker } from "@/components/kbeauty/ExposureTicker";
import { OwnerTag } from "@/components/kbeauty/OwnerTag";
import { CompanyName } from "@/components/kbeauty/ReferenceLinks";
import { TrackListView } from "@/components/kbeauty/ShelfTrackRecord";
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
    expect(count(html, "<svg")).toBeGreaterThan(20);
  });

  it("names an untitled listing by its ASIN, and marks a K-brand row by its brand and owner", () => {
    expect(plain).toContain("Untitled listing · UNTUS");
    expect(plain).toMatch(/medicube · APR Corp 278470\.KS — medicube Zero Pore Pad/);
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

describe("OwnerTag renders the Shelf lede's owner markup unchanged", () => {
  /** The lede's owner, as ShelfPanel rendered it on main 29c13ea (inline). */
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
    return createElement(
      Fragment,
      null,
      createElement(CompanyName, { id: o.id, className: "text-text-dim", children: o.name }),
      " ",
      createElement(
        "span",
        {
          className: `rounded-full border px-1 text-micro font-semibold tracking-wider ${EXPRESSION_CHIP[o.expression].cls}`,
          title: o.pendingViaName ? `${o.pendingViaName} is the entity preparing to list, not ${o.name}.` : EXPRESSION_CHIP[o.expression].title,
        },
        EXPRESSION_CHIP[o.expression].label,
        o.pendingViaName && ` · via ${o.pendingViaName}`,
      ),
    );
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
});
