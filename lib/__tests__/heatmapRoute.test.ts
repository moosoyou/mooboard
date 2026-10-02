import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  buildHeatmap,
  classMove,
  HEATMAP_DEFAULT,
  heatmapNeighbors,
  heatmapStateFromPath,
  heatmapStaticSlugs,
  parseHeatmap,
} from "../heatmapRoute";
import { REGIONS } from "../regions";
import { COMMODITY_CATEGORIES } from "../commodities";

const ROOT = path.resolve(__dirname, "../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");
const pathOf = (slug: string[]) => ["/heatmap", ...slug].join("/");

const EQUITY_REGIONS = REGIONS.filter((r) => r.id !== "crypto").map((r) => r.id);
const COMMODITY_CATS = ["all", ...COMMODITY_CATEGORIES];

describe("heatmap addresses", () => {
  it("give each sheet its own path, the default mode left out", () => {
    expect(buildHeatmap(HEATMAP_DEFAULT)).toBe("/heatmap/equity/sp");
    expect(buildHeatmap({ ...HEATMAP_DEFAULT, region: "kospi", mode: "movers" })).toBe("/heatmap/equity/kospi/movers");
    expect(buildHeatmap({ ...HEATMAP_DEFAULT, assetClass: "commodity", commodityCat: "Energy" })).toBe(
      "/heatmap/commodity/Energy",
    );
    expect(
      buildHeatmap({ ...HEATMAP_DEFAULT, assetClass: "crypto", cryptoMarket: "tradfi", metric: "changePct", mode: "rank" }),
    ).toBe("/heatmap/crypto/tradfi/changePct/rank");
  });

  it("open the default sheet at /heatmap and on anything unknown, without throwing", () => {
    for (const p of ["/heatmap", "/heatmap/", "/heatmap/nope", "/heatmap/equity", "/heatmap/equity/crypto"]) {
      expect(heatmapStateFromPath(p), p).toEqual(HEATMAP_DEFAULT);
    }
    expect(parseHeatmap(undefined)).toEqual(HEATMAP_DEFAULT);
    // A bad segment falls back on its own; the rest of the path still counts.
    expect(heatmapStateFromPath("/heatmap/equity/nope/movers")).toEqual({ ...HEATMAP_DEFAULT, mode: "movers" });
    expect(heatmapStateFromPath("/heatmap/crypto/nope/changePct")).toEqual({
      ...HEATMAP_DEFAULT,
      assetClass: "crypto",
      metric: "changePct",
    });
    expect(heatmapStateFromPath("/heatmap/commodity/energy")).toEqual({ ...HEATMAP_DEFAULT, assetClass: "commodity" });
  });

  it("read back exactly the sheet they were built from", () => {
    for (const slug of heatmapStaticSlugs().slice(1)) {
      const st = parseHeatmap(slug);
      expect(buildHeatmap(st), slug.join("/")).toBe(pathOf(slug));
      expect(heatmapStateFromPath(pathOf(slug))).toEqual(st);
    }
  });
});

describe("the prerendered addresses", () => {
  const slugs = heatmapStaticSlugs();
  const paths = slugs.map(pathOf);

  it("are /heatmap plus every canonical sheet, once each", () => {
    expect(slugs[0]).toEqual([]);
    expect(new Set(paths).size).toBe(paths.length);
    const modes = 3;
    expect(slugs.length).toBe(1 + modes * (EQUITY_REGIONS.length + COMMODITY_CATS.length + 2 * 3));
    for (const p of paths.slice(1)) expect(buildHeatmap(heatmapStateFromPath(p)), p).toBe(p);
  });

  it("cover every sheet a click can reach", () => {
    const known = new Set(paths);
    for (const p of paths.slice(1)) {
      for (const n of heatmapNeighbors(heatmapStateFromPath(p))) expect(known.has(n), `${p} → ${n}`).toBe(true);
    }
  });
});

describe("the moves a click makes", () => {
  it("switch to Crypto from a ranking onto the crypto heatmap, and keep the mode otherwise", () => {
    const rank = { ...HEATMAP_DEFAULT, mode: "rank" as const };
    expect(classMove(rank, "crypto")).toEqual({ assetClass: "crypto", mode: "heatmap" });
    expect(classMove(rank, "commodity")).toEqual({ assetClass: "commodity" });
    expect(classMove({ ...HEATMAP_DEFAULT, mode: "movers" }, "crypto")).toEqual({ assetClass: "crypto" });
  });

  it("are prefetched: the other classes and modes, and every sub-category of the class shown", () => {
    const equity = heatmapNeighbors({ ...HEATMAP_DEFAULT, region: "hkex", mode: "rank" });
    expect(equity).toEqual(
      expect.arrayContaining([
        "/heatmap/crypto/crypto/volumeUsd",
        "/heatmap/commodity/all/rank",
        "/heatmap/equity/hkex",
        "/heatmap/equity/hkex/movers",
        "/heatmap/equity/sp/rank",
        "/heatmap/equity/japan/rank",
      ]),
    );
    // Not the sheet already shown, and nothing twice.
    expect(equity).not.toContain("/heatmap/equity/hkex/rank");
    expect(new Set(equity).size).toBe(equity.length);
    expect(equity.length).toBe(2 + 2 + (EQUITY_REGIONS.length - 1));

    const crypto = heatmapNeighbors({ ...HEATMAP_DEFAULT, assetClass: "crypto" });
    expect(crypto.sort()).toEqual(
      [
        "/heatmap/equity/sp",
        "/heatmap/commodity/all",
        "/heatmap/crypto/crypto/volumeUsd/movers",
        "/heatmap/crypto/crypto/volumeUsd/rank",
        "/heatmap/crypto/tradfi/volumeUsd",
        "/heatmap/crypto/crypto/openInterestUsd",
        "/heatmap/crypto/crypto/changePct",
      ].sort(),
    );
  });
});

describe("the route files", () => {
  it("host the board in the layout, which stays mounted across moves; the page renders nothing", () => {
    // A layout is not remounted when the page under it changes, so a
    // router.push between sheets keeps the board. The page is still a real
    // route, with its own router-tree entry for Back and Forward to restore.
    const layout = read("app/heatmap/layout.tsx");
    expect(layout).toMatch(/<Dashboard initial=\{\{ view: "heatmap" \}\} \/>/);
    expect(layout).toMatch(/\{children\}/);
    const page = read("app/heatmap/[[...slug]]/page.tsx");
    expect(page).toMatch(/export default function \w+\(\) \{\s*return null;\s*\}/);
    // A second board in the page would mount twice, and remount on every move.
    expect(page).not.toMatch(/<Dashboard|import \{ Dashboard \}/);
    expect(page).toMatch(/generateStaticParams\(\)[\s\S]*heatmapStaticSlugs\(\)/);
  });
});

describe("the panel's navigation", () => {
  const src = read("components/MoversPanel.tsx");
  const code = src.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");

  it("moves with router.push, no scroll, built on the live or in-flight address", () => {
    expect(code).toMatch(/router\.push\(href, \{ scroll: false \}\)/);
    expect(code).toMatch(/heatmapStateFromPath\(inFlight\.current \?\? window\.location\.pathname\)/);
    // A click on what is already shown adds no history entry.
    expect(code).toMatch(/if \(href === buildHeatmap\(current\)\) return;/);
    // The class buttons decide from that same address, not this render's mode.
    expect(code).toMatch(/go\(\(current\) => classMove\(current, c\.id\)\)/);
    expect(code).not.toMatch(/useSearchParams\s*\(/);
  });

  it("never moves with raw history.pushState or replaceState", () => {
    // Next 16's patched history.pushState stores the CURRENT router tree in
    // each entry it adds, so /heatmap/crypto/… was stored with the /heatmap
    // page's tree. After a refresh, Back restored those mismatched entries:
    // the URL moved while the panel stayed on one sheet, and every later
    // toggle changed only the URL. router.push stores each address with its
    // own tree.
    for (const f of ["components/MoversPanel.tsx", "app/heatmap/layout.tsx", "app/heatmap/[[...slug]]/page.tsx"]) {
      const c = read(f).replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, "");
      expect(c, f).not.toMatch(/history\.(pushState|replaceState)\s*\(/);
    }
  });

  it("prefetches the sheets one click away", () => {
    expect(code).toMatch(/for \(const href of heatmapNeighbors\(heatmapStateFromPath\(pathname\)\)\) router\.prefetch\(href\)/);
  });
});
