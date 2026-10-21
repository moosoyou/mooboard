import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { ShelfGallery } from "@/components/kbeauty/ShelfGallery";
import { RankArrows } from "@/components/kbeauty/RankArrows";
import { ShelfConcentration } from "@/components/kbeauty/ShelfConcentration";
import fs from "node:fs";
import path from "node:path";
import { MATERIALITY } from "@/components/kbeauty/UniverseRows";
import { ABOUT_THE_DATA } from "../aboutData";
import { buildIndex, exposureOf, resolveBrand } from "../bridge";
import type { ShelfCapture, ShelfSlot } from "../shelf";
import { turnoverSentences } from "../historyText";
import { KBEAUTY_COMPANIES } from "../universe";
import { L, ledgerOf } from "./shelfFixtures";

/**
 * BIOHEAL BOH is CJ Olive Young's house brand; CJ Olive Young is unlisted, and
 * the ticker the board gives it is its parent's, CJ Corp 001040.KS. Today's
 * row on Japan read "BIOHEAL BOH · CJ Olive Young · 001040.KS · B0D82F2CXR",
 * as if the retailer were listed under that code. Every place a shelf row or
 * rail prints that ticker now names the group first: "via CJ Corp 001040.KS".
 */
const text = (el: ReactElement) =>
  renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, el))
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const ladder = (date: string, place: Record<number, ShelfSlot>): ShelfCapture => ({
  marketplace: "JP",
  node: "beauty",
  date,
  expectedSlots: 100,
  slots: Array.from({ length: 100 }, (_, i) => place[i + 1] ?? { rank: i + 1, asin: `F${String(i).padStart(4, "0")}`, title: `Filler product ${i}` }),
});
const boh = (rank: number): ShelfSlot => ({ rank, asin: "B0D82F2CXR", brand: "BIOHEAL BOH", title: "バイオヒールボ(BOH)プロバイオダーム 3Dリフティング クリーム" });

describe("a ticker that belongs to a listed parent names it, on every shelf row and rail", () => {
  it("resolves BIOHEAL BOH to CJ Olive Young, whose ticker is CJ Corp's", () => {
    const res = resolveBrand(buildIndex(KBEAUTY_COMPANIES), "BIOHEAL BOH", "2026-10-21", "JP");
    expect(res?.company.nameEn).toBe("CJ Olive Young");
    const { ticker, via } = exposureOf(res, "JP");
    expect([ticker, via?.nameEn]).toEqual(["001040.KS", "CJ Corp"]);
  });

  it("Today: the rail and the listing row print 'via CJ Corp' before 001040.KS, never the ticker bare beside CJ Olive Young", () => {
    const out = text(createElement(ShelfGallery, { captures: { JP: ladder("2026-10-21", { 7: boh(7) }) }, priors: { JP: ladder("2026-10-20", { 17: boh(17) }) } }));
    expect(out).toContain("BIOHEAL BOH");
    expect(out).toContain("CJ Olive Young via CJ Corp 001040.KS B0D82F2CXR");
    // Rail and row: every 001040.KS on the view is preceded by its group.
    expect(out.match(/001040\.KS/g)?.length).toBeGreaterThanOrEqual(2);
    expect(out.match(/via CJ Corp 001040\.KS/g)?.length).toBe(out.match(/001040\.KS/g)?.length);
  });

  it("Movement: the rail prints 'via CJ Corp' before 001040.KS", () => {
    const out = text(createElement(RankArrows, { captures: { JP: ladder("2026-10-21", { 7: boh(7) }) }, priors: { JP: ladder("2026-10-20", { 17: boh(17) }) } }));
    expect(out).toContain("CJ Olive Young via CJ Corp 001040.KS");
    expect(out.match(/via CJ Corp 001040\.KS/g)?.length).toBe(out.match(/001040\.KS/g)?.length);
    // The rail's counts are floors, each brand's too, as on Today's rail.
    expect(out).toMatch(/All brands ≥ 1/);
  });
});

describe("History › Who holds and the Overview's top owner name a parent's ticker too", () => {
  it("Who holds prints 'via Amorepacific' before COSRX Inc's 090430.KS chip, and its title says so: never the ticker bare beside the owner", () => {
    // shelfFixtures: COSRX Inc is credited from 10 Sep; its ticker is its parent's (viaName Amorepacific), as CJ Olive Young's is CJ Corp's.
    const H = ledgerOf("2026-08-01", "2026-09-29", { US: () => ({ place: { 3: L("AN1", "Anua toner"), 5: L("MC1", "medicube cream"), 8: L("CX1", "COSRX snail") } }) });
    const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(ShelfConcentration, { data: H })));
    const out = html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
    expect(out).toContain("via Amorepacific 090430.KS");
    expect(out.match(/090430\.KS/g)?.length).toBe(out.match(/via Amorepacific 090430\.KS/g)?.length);
    expect(html).toContain('title="COSRX Inc (via Amorepacific) — open the 090430.KS chart"');
    // APR's own ticker stays bare: it is APR's.
    expect(out).toMatch(/(?<!via \S+ )278470\.KS/);
  });

  it("the Overview's top-owner chip names the parent where the ticker is one", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "components/kbeauty/OverviewPanel.tsx"), "utf8");
    expect(src).toContain('{n.viaName && <span className="whitespace-nowrap text-micro text-text-faint">via {n.viaName}</span>}');
    expect(src).toContain('title={`${n.name}${n.viaName ? ` (via ${n.viaName})` : ""} — open the ${n.ticker} chart`}');
  });
});

describe("materiality and its Reference limit say how much of a business runs through Amazon, never that slots read it", () => {
  it("keeps the slot caveat out of the labels: 'shelf minor' no longer implies that a material company's slots are a read of its results", () => {
    expect(MATERIALITY.minor.title).toBe("Judged a real but small channel for this company (a declared judgement).");
    expect(MATERIALITY.material.title).toBe("Judged a channel that matters to this company's results (a declared judgement).");
    // All three judged labels say so, as the Reference does; none states the channel as a fact.
    for (const k of ["material", "minor", "not_applicable"] as const) expect(MATERIALITY[k].title).toContain("(a declared judgement)");
    expect(MATERIALITY.material.title).not.toMatch(/move with/);
    for (const m of Object.values(MATERIALITY)) expect(m.title).not.toMatch(/\bread of\b|\bslots?\b/);
    // 'Not this channel' is a declared judgement, never a fact about selling or absence: CJ Olive Young carries it while BIOHEAL BOH holds slots in Japan.
    expect(MATERIALITY.not_applicable.title).toBe(
      "Judged not a channel this company relies on (a declared judgement): what Amazon's lists show of it, or do not, says little about how it is trading.",
    );
    expect(MATERIALITY.not_applicable.title).not.toMatch(/does not meaningfully sell|absence from the list says nothing/);
  });

  it("words the filings limit as what runs through Amazon, not what the shelf can see of a company", () => {
    const filings = ABOUT_THE_DATA.find((s) => s.id === "filings")!;
    expect(filings.limits).toContain("Channel materiality — how much of a company's business runs through Amazon — is a declared judgement, not a measurement.");
    expect(filings.limits.join(" ")).not.toMatch(/shelf can see/);
  });
});

describe("two labels that say the same of the same dates are said once (APR's On Amazon footer)", () => {
  const SHARES = ["the 30-day share", "the 30-day shares"] as const;
  const CHANGES = ["the change vs the 30 days before", "the changes vs the 30 days before"] as const;
  const SO = ["does the change vs the 30 days before", "do the changes vs the 30 days before"] as const;
  const span = (who: string) => ({ who, dates: ["2026-10-08"], after: null });

  it("merges them into one sentence, its verb by the second reading's number", () => {
    expect(turnoverSentences([[span("US"), span("Spain")], 2, SHARES], [[span("US"), span("Spain")], 2, CHANGES], SO)).toBe(
      "The 30-day shares span the market-wide turnover of 8 Oct, and so do the changes vs the 30 days before.",
    );
    expect(turnoverSentences([[span("US")], 1, SHARES], [[span("US")], 1, CHANGES], SO)).toBe(
      "The 30-day share spans the market-wide turnover of 8 Oct, and so does the change vs the 30 days before.",
    );
  });

  it("keeps two sentences where they differ in anything but their subject, and says one where only one is labelled", () => {
    const starts = (who: string) => ({ who, dates: ["2026-10-08"], starts: "earlier" as const });
    expect(turnoverSentences([[span("US")], 1, SHARES], [[starts("US")], 1, CHANGES], SO)).toBe(
      "The 30-day share spans the market-wide turnover of 8 Oct. The change vs the 30 days before starts on the market-wide turnover of 8 Oct: its earlier window opens on it, with no day before it.",
    );
    expect(turnoverSentences([[span("US")], 1, SHARES], [[], 0, CHANGES], SO)).toBe("The 30-day share spans the market-wide turnover of 8 Oct.");
    expect(turnoverSentences([[], 0, SHARES], [[], 0, CHANGES], SO)).toBeNull();
  });
});
