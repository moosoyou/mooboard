import { describe, expect, it } from "vitest";
import { normalizeBioPharmaDiveRows } from "../capitalFlowBioPharmaDive";
import type { HealthcareDeal } from "../capitalFlowTypes";
import { scoreDeal } from "../capitalFlowScoring";
import { buildBuyerMap, buildHeatmap, buildTherapeuticCategoryMix, buildYtdFrame, capitalFlowStats } from "../capitalFlowStats";
import { parseUsdAmount } from "../capitalFlowExtract";
import { buildBuyerFocusSummary, buildDealCrossLinks, filterDealsByBuyer } from "../capitalFlowView";

function deal(partial: Partial<HealthcareDeal>): HealthcareDeal {
  const base = {
    id: partial.id ?? "d1",
    announcedAt: Date.UTC(2026, 5, 24),
    buyer: partial.buyer ?? "Big Pharma",
    buyerTicker: partial.buyerTicker ?? "BPH",
    seller: partial.seller ?? "Target Bio",
    sellerTicker: null,
    asset: partial.asset ?? "Drug A",
    indication: partial.indication ?? "Cancer",
    dealType: partial.dealType ?? "m&a",
    modality: partial.modality ?? "adc",
    therapeuticArea: partial.therapeuticArea ?? "oncology",
    upfrontUsd: partial.upfrontUsd ?? 1_000_000_000,
    totalValueUsd: partial.totalValueUsd ?? 5_000_000_000,
    economicsQuality: partial.economicsQuality ?? "disclosed",
    sourceName: partial.sourceName ?? "Business Wire",
    sourceUrl: "https://example.com",
    sourceTier: partial.sourceTier ?? "official-pr",
    confidence: partial.confidence ?? "high",
    evidence: "Big Pharma acquires Target Bio for $5 billion.",
    strategicRationale: "Strategic rationale.",
    pmReadThrough: "PM read-through.",
    coverageCount: partial.coverageCount ?? 2,
  } satisfies Omit<HealthcareDeal, "scores" | "riskLabel">;
  return { ...base, ...scoreDeal(base), ...partial } as HealthcareDeal;
}

describe("capitalFlow", () => {
  it("parses disclosed USD-style deal amounts", () => {
    expect(parseUsdAmount("acquire Target for $5.2 billion")).toBe(5_200_000_000);
    expect(parseUsdAmount("$250 million upfront payment", "upfront")).toBe(250_000_000);
  });

  it("scores source quality and economics separately from the final heat score", () => {
    const high = deal({ dealType: "m&a", upfrontUsd: 1_000_000_000, totalValueUsd: 5_000_000_000, economicsQuality: "disclosed" });
    const low = deal({ dealType: "option", upfrontUsd: null, totalValueUsd: 2_000_000_000, economicsQuality: "partial", sourceTier: "reputable-media", coverageCount: 1 });
    expect(high.scores.economicCommitment).toBeGreaterThan(low.scores.economicCommitment);
    expect(high.scores.sourceQuality).toBeGreaterThan(low.scores.sourceQuality);
    expect(high.scores.total).toBeGreaterThan(low.scores.total);
  });

  it("builds modality and therapeutic-area heatmap cells", () => {
    const cells = buildHeatmap([
      deal({ id: "adc", modality: "adc", therapeuticArea: "oncology" }),
      deal({ id: "rna", modality: "rna", therapeuticArea: "metabolic", dealType: "licensing", upfrontUsd: 150_000_000 }),
    ]);
    expect(cells).toEqual(expect.arrayContaining([
      expect.objectContaining({ modality: "adc", therapeuticArea: "oncology", dealCount: 1 }),
      expect.objectContaining({ modality: "rna", therapeuticArea: "metabolic", dealCount: 1 }),
    ]));
  });

  it("builds therapeutic category mix without requiring modality presentation", () => {
    const mix = buildTherapeuticCategoryMix([
      deal({ id: "onc-1", therapeuticArea: "oncology", modality: "unknown", buyer: "Buyer A", totalValueUsd: 2_000_000_000 }),
      deal({ id: "onc-2", therapeuticArea: "oncology", modality: "adc", buyer: "Buyer A", totalValueUsd: 1_000_000_000 }),
      deal({ id: "rare", therapeuticArea: "rare-disease", modality: "unknown", buyer: "Buyer B", totalValueUsd: 500_000_000 }),
    ]);

    expect(mix[0]).toEqual(expect.objectContaining({ therapeuticArea: "oncology", dealCount: 2, topBuyer: "Buyer A" }));
    expect(mix[0].shareOfDeals).toBeCloseTo(2 / 3);
  });

  it("summarizes quality, M&A share, and disclosed economics", () => {
    const stats = capitalFlowStats([
      deal({ id: "ma", dealType: "m&a" }),
      deal({ id: "lic", dealType: "licensing", upfrontUsd: null, totalValueUsd: null, economicsQuality: "undisclosed", sourceTier: "reputable-media" }),
    ]);
    expect(stats.totalDeals).toBe(2);
    expect(stats.maShare).toBe(0.5);
    expect(stats.disclosedEconomicsShare).toBe(0.5);
    expect(stats.hottestModality).toBeTruthy();
  });

  it("builds an acquirer activity map with share and latest deal freshness", () => {
    const buyers = buildBuyerMap([
      deal({ id: "a-older", buyer: "Active Pharma", announcedAt: Date.UTC(2026, 0, 12), totalValueUsd: 800_000_000, therapeuticArea: "oncology" }),
      deal({ id: "a-newer", buyer: "Active Pharma", announcedAt: Date.UTC(2026, 4, 2), totalValueUsd: 1_200_000_000, therapeuticArea: "oncology" }),
      deal({ id: "b", buyer: "Single Buyer", announcedAt: Date.UTC(2026, 3, 5), totalValueUsd: 5_000_000_000, therapeuticArea: "rare-disease" }),
    ]);

    expect(buyers[0]).toEqual(expect.objectContaining({
      buyer: "Active Pharma",
      dealCount: 2,
      shareOfDeals: 2 / 3,
      latestDealAt: Date.UTC(2026, 4, 2),
      preferredTherapeuticArea: "oncology",
    }));
    expect(buyers[1]).toEqual(expect.objectContaining({ buyer: "Single Buyer", dealCount: 1, shareOfDeals: 1 / 3 }));
  });

  it("filters the deal tape by selected strategic acquirer without fuzzy cross-buyer matches", () => {
    const deals = [
      deal({ id: "lly-1", buyer: "Eli Lilly", seller: "Target A" }),
      deal({ id: "lly-2", buyer: " Eli Lilly ", seller: "Target B" }),
      deal({ id: "ucb", buyer: "UCB", seller: "Target C" }),
      deal({ id: "lilly-asia", buyer: "Lilly Asia Ventures", seller: "Target D" }),
    ];

    expect(filterDealsByBuyer(deals, "Eli Lilly").map((d) => d.id)).toEqual(["lly-1", "lly-2"]);
    expect(filterDealsByBuyer(deals, null)).toHaveLength(4);
  });

  it("builds a focused acquirer summary from the filtered deal tape", () => {
    const deals = [
      deal({ id: "lly-1", buyer: "Eli Lilly", announcedAt: Date.UTC(2026, 3, 1), totalValueUsd: 4_000_000_000, therapeuticArea: "oncology" }),
      deal({ id: "lly-2", buyer: "Eli Lilly", announcedAt: Date.UTC(2026, 4, 1), totalValueUsd: 5_500_000_000, therapeuticArea: "oncology" }),
      deal({ id: "ucb", buyer: "UCB", announcedAt: Date.UTC(2026, 4, 3), totalValueUsd: 2_000_000_000, therapeuticArea: "immunology" }),
    ];

    expect(buildBuyerFocusSummary(deals, "Eli Lilly")).toEqual(expect.objectContaining({
      buyer: "Eli Lilly",
      dealCount: 2,
      totalValueUsd: 9_500_000_000,
      latestDealAt: Date.UTC(2026, 4, 1),
      topTherapeuticArea: "oncology",
    }));
    expect(buildBuyerFocusSummary(deals, null)).toBeNull();
  });



  it("links deal rows to exact biopharma tape and catalyst company matches", () => {
    const targetDeal = deal({
      id: "az-fusion",
      buyer: "AstraZeneca",
      buyerTicker: "AZN",
      seller: "Fusion Pharmaceuticals",
      sellerTicker: "FUSN",
    });
    const links = buildDealCrossLinks(
      targetDeal,
      [
        {
          id: "event-fusion",
          company: "Fusion Pharmaceuticals Inc.",
          symbol: "FUSN",
          type: "deal",
          source: { tier: "official-pr" },
        } as any,
        {
          id: "event-fuzzy",
          company: "Fusion Energy Corp",
          symbol: "FUSE",
          type: "clinical",
          source: { tier: "reputable-media" },
        } as any,
      ],
      [
        {
          id: "cal-azn",
          company: "AstraZeneca PLC",
          symbol: "AZN",
          sourceStatus: "calendar-grade",
        } as any,
      ],
    );

    expect(links).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "tape", side: "target", href: "/biopharma/deal" }),
      expect.objectContaining({ kind: "catalyst", side: "buyer", href: "/biopharma/catalyst" }),
    ]));
    expect(links).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ matchKey: "FUSE" }),
    ]));
  });

  it("builds a YTD progress frame against comparable prior-year tape", () => {
    const frame = buildYtdFrame([
      deal({ id: "current-1", announcedAt: Date.UTC(2026, 0, 15), totalValueUsd: 2_000_000_000 }),
      deal({ id: "current-2", announcedAt: Date.UTC(2026, 3, 15), totalValueUsd: 4_000_000_000 }),
      deal({ id: "prior-ytd", announcedAt: Date.UTC(2025, 1, 15), totalValueUsd: 1_000_000_000 }),
      deal({ id: "prior-late", announcedAt: Date.UTC(2025, 9, 15), totalValueUsd: 3_000_000_000 }),
    ], Date.UTC(2026, 5, 24));

    expect(frame.currentYear).toBe(2026);
    expect(frame.ytd.dealCount).toBe(2);
    expect(frame.priorYtd.dealCount).toBe(1);
    expect(frame.priorFullYear.dealCount).toBe(2);
    expect(frame.impliedFullYearDealCount).toBeGreaterThan(frame.ytd.dealCount);
    expect(frame.elapsedYearPct).toBeGreaterThan(0.4);
  });

  it("normalizes BioPharma Dive tracker rows into scored M&A deal objects", () => {
    const rows = normalizeBioPharmaDiveRows([
      {
        acquired_company: "Fusion Pharmaceuticals",
        acquirer: "AstraZeneca",
        additional_consideration: "Contingent payment worth $250 million",
        currency: "$",
        date_of_deal_announcement: "3/19/2024",
        link_to_deal_coverage: "https://example.com/fusion",
        premium_over_prev_days_close: "0.97",
        price_paid_cash_mil: "2000",
        price_paid_equity_mil: "",
        therapeutic_focus: "Cancer",
        total_consideration_mil: "2000",
      },
    ], Date.UTC(2026, 0, 1));

    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual(expect.objectContaining({
      buyer: "AstraZeneca",
      seller: "Fusion Pharmaceuticals",
      dealType: "m&a",
      modality: "radiopharma",
      therapeuticArea: "oncology",
      totalValueUsd: 2_000_000_000,
      sourceName: "BioPharma Dive M&A tracker",
      confidence: "high",
    }));
    expect(rows[0].pmReadThrough).toContain("verify asset, stage, and endpoint detail");
    expect(rows[0].pmReadThrough).not.toMatch(/asset-level diligence/i);
    expect(rows[0].scores.total).toBeGreaterThan(0);
  });
});
