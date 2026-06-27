export type CapitalFlowWindow = "30d" | "90d" | "6m" | "ytd" | "1y" | "all";
export type DealType = "m&a" | "licensing" | "collaboration" | "option" | "royalty" | "equity" | "regional-rights" | "other";
export type DealModality =
  | "adc"
  | "radiopharma"
  | "cell-therapy"
  | "gene-therapy"
  | "rna"
  | "antibody"
  | "bispecific"
  | "small-molecule"
  | "protein-degrader"
  | "vaccine"
  | "ai-discovery"
  | "platform"
  | "other"
  | "unknown";
export type DealTherapeuticArea =
  | "oncology"
  | "immunology"
  | "metabolic"
  | "rare-disease"
  | "cns"
  | "cardiovascular"
  | "ophthalmology"
  | "infectious-disease"
  | "respiratory"
  | "other"
  | "unknown";
export type RiskAppetiteLabel = "risk-on" | "selective" | "risk-sharing" | "defensive" | "risk-off";

export interface CapitalFlowScoreBreakdown {
  sourceQuality: number;
  economicCommitment: number;
  strategicRelevance: number;
  modalityMomentum: number;
  riskAppetite: number;
  total: number;
}

export interface HealthcareDeal {
  id: string;
  announcedAt: number;
  buyer: string;
  buyerTicker: string | null;
  seller: string;
  sellerTicker: string | null;
  asset: string | null;
  indication: string | null;
  dealType: DealType;
  modality: DealModality;
  therapeuticArea: DealTherapeuticArea;
  upfrontUsd: number | null;
  totalValueUsd: number | null;
  economicsQuality: "disclosed" | "partial" | "undisclosed";
  sourceName: string;
  sourceUrl: string;
  sourceTier: "official-pr" | "filing" | "specialist-media" | "wire" | "reputable-media" | "unverified";
  confidence: "high" | "medium" | "low";
  evidence: string;
  strategicRationale: string;
  pmReadThrough: string;
  scores: CapitalFlowScoreBreakdown;
  riskLabel: RiskAppetiteLabel;
  coverageCount: number;
}

export interface HeatmapCell {
  modality: DealModality;
  therapeuticArea: DealTherapeuticArea;
  dealCount: number;
  upfrontUsd: number;
  totalValueUsd: number;
  heatScore: number;
  avgQualityScore: number;
  dominantDealType: DealType;
  signal: string;
}

export interface TherapeuticCategoryCell {
  therapeuticArea: DealTherapeuticArea;
  dealCount: number;
  upfrontUsd: number;
  totalValueUsd: number;
  shareOfDeals: number;
  avgQualityScore: number;
  topBuyer: string | null;
  signal: string;
}

export interface BuyerActivity {
  buyer: string;
  dealCount: number;
  shareOfDeals: number;
  latestDealAt: number;
  totalValueUsd: number;
  upfrontUsd: number;
  preferredModality: DealModality;
  preferredTherapeuticArea: DealTherapeuticArea;
  riskLabel: RiskAppetiteLabel;
}

export interface CapitalFlowPeriodTrend {
  period: string;
  dealCount: number;
  totalValueUsd: number;
  upfrontUsd: number;
  maShare: number;
  topTherapeuticArea: DealTherapeuticArea | null;
  topModality: DealModality | null;
}

export interface CapitalFlowStats {
  totalDeals: number;
  disclosedTotalUsd: number;
  disclosedUpfrontUsd: number;
  upfrontToTotalRatio: number | null;
  maShare: number;
  licensingShare: number;
  officialAnchoredShare: number;
  disclosedEconomicsShare: number;
  hottestModality: DealModality | null;
  hottestTherapeuticArea: DealTherapeuticArea | null;
  riskLabel: RiskAppetiteLabel;
}

export interface CapitalFlowYtdFrame {
  currentYear: number;
  asOfDayOfYear: number;
  elapsedYearPct: number;
  ytd: CapitalFlowPeriodTrend;
  priorYtd: CapitalFlowPeriodTrend;
  priorFullYear: CapitalFlowPeriodTrend;
  dealCountYoY: number | null;
  totalValueYoY: number | null;
  impliedFullYearDealCount: number;
  impliedFullYearTotalValueUsd: number;
  paceVsPriorFullYearDeals: number | null;
  paceVsPriorFullYearValue: number | null;
  progressSignal: "ahead" | "in-line" | "lagging" | "insufficient-data";
}

export interface CapitalFlowSourceLane {
  id: string;
  label: string;
  status: "active" | "planned" | "seed-next";
  rows: number;
  note: string;
}

export interface CapitalFlowDealBrief {
  dealId: string;
  /** Hard facts taken straight from the tracker/source (parties, type, disclosed
   * economics, date, named asset/indication when source-extracted). Never
   * includes inferred modality/therapeutic-area. */
  knownFromSource: string[];
  /** Interpretation (clearly separated from facts in the UI). */
  specificRationaleImplication: string;
  keyRisk: string;
  /** Open diligence questions / next evidence — framed as questions, not claims. */
  watchNext: string;
  confidence: "deterministic" | "llm";
  sourceUrl: string;
}

export interface CapitalFlowResponse {
  deals: HealthcareDeal[];
  stats: CapitalFlowStats;
  heatmap: HeatmapCell[];
  categoryMix: TherapeuticCategoryCell[];
  buyerMap: BuyerActivity[];
  annualTrend: CapitalFlowPeriodTrend[];
  ytdFrame: CapitalFlowYtdFrame;
  sourceLanes: CapitalFlowSourceLane[];
  window: CapitalFlowWindow;
  mode: "feed-derived" | "hybrid" | "demo" | "historical";
  updatedAt: number;
}
