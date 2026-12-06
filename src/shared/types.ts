export type TopicType = "market_movements" | "wallets";

export type DetectorType =
  | "volume_anomaly"
  | "category_momentum"
  | "liquidity_stress";

export type SubjectType = "asset" | "category" | "pool" | "wallet";

export type ConfidenceLevel = "high" | "medium" | "low";

export type QualityTag =
  | "broad_move"
  | "concentrated_move"
  | "high_turnover"
  | "persistent";

export interface ReceiptChip {
  label: string;
  value: string;
}

export interface FeedSignalItem {
  id: number;
  slug: string;
  topic: TopicType;
  detectorType: DetectorType;
  plainLabel: string;
  subjectType: SubjectType;
  subjectId: string;
  title: string;
  summary: string;
  qualityTag: QualityTag;
  plainQualityTag: string;
  severityScore: number;
  confidence: ConfidenceLevel;
  detectionWindow: string;
  baselineWindow: string;
  detectedAt: string;
  receiptMetrics: ReceiptChip[];
  sparkline7d: number[];
}

export interface SectorPulseItem {
  categorySlug: string;
  categoryName: string;
  volume24hUsd: number;
  volume7dAvgUsd: number | null;
  volumeRatioVs7d: number | null;
  marketCapUsd: number | null;
  activeAssetCount: number;
  mcapCoveredCount: number;
  top3VolumeShare: number | null;
  hhiVolume: number | null;
  structureLabel: string;
}

export interface EcosystemOverview {
  solPriceUsd: number | null;
  solChange24h: number | null;
  solVolume24hUsd: number | null;
  activeSignalsCount: number;
  signalBreakdown: {
    sector: number;
    token: number;
    pool: number;
  };
  topCategory: {
    name: string;
    ratioVs7d: number | null;
    structureLabel: string;
  } | null;
  trackedTokensCount: number;
  trackedPoolsCount: number;
  snapshotCoverageHours: number;
  lastSyncedAt: string | null;
}

export interface FeedResponse {
  ecosystemOverview: EcosystemOverview;
  sectors: SectorPulseItem[];
  signals: FeedSignalItem[];
}

export interface InvestigationContributor {
  id: string;
  name: string;
  symbol?: string;
  address?: string;
  volume24hUsd: number;
  sharePct: number;
  change7dPct?: number | null;
  liquidityUsd?: number | null;
  buyers24h?: number | null;
  sellers24h?: number | null;
}

export interface InvestigationHistoricalSeries {
  dates: string[];
  volumes: number[];
  prices?: number[];
  rolling7dMean?: number | null;
  unitLabel: string;
}

export interface InvestigationMethodology {
  formulaSummary: string;
  technicalDetails: string;
  endpointsUsed: string[];
  sampleSize: number;
  limitations: string[];
}

export interface InvestigationEnrichment {
  liquidityHistoryStatus: "collecting" | "available" | "not_applicable";
  snapshotHoursCollected: number;
  lpEventsSummary?: {
    supported: boolean;
    dexName: string;
    addCount24h: number;
    removeCount24h: number;
    netUsd24h: number | null;
  };
  newsItems: Array<{
    title: string;
    url: string;
    publishedAt: string | null;
    source: string | null;
  }>;
  topHoldersSummary?: {
    available: boolean;
    top10Pct: number | null;
    note: string;
  };
  topTradersSummary?: {
    available: boolean;
    traderCount: number;
    stillHoldingCount: number;
    exitedCount: number;
    totalRealizedPnlUsd: number;
    traders: Array<{
      address: string;
      label: string | null;
      realizedPnlUsd: number;
      totalBuyUsd: number;
      totalSellUsd: number;
      stillHolding: boolean;
      explorerUrl: string;
    }>;
    note: string;
  };
}

export interface InvestigationAIExplanation {
  whatHappened: string;
  keyDrivers: string[];
  significanceAssessment: string;
  caveatsAndLimitations: string[];
  source: "gemini" | "deterministic_fallback";
}

export interface InvestigationDetail {
  signal: FeedSignalItem;
  evidence: Array<{
    metricName: string;
    observedValue: number;
    baselineValue: number | null;
    deltaPct: number | null;
    zScore: number | null;
    sampleSize: number | null;
    notes: string | null;
  }>;
  contributors: InvestigationContributor[];
  historicalSeries: InvestigationHistoricalSeries;
  enrichment: InvestigationEnrichment;
  methodology: InvestigationMethodology;
  aiExplanation: InvestigationAIExplanation;
  solanaAddressToVerify: {
    address: string;
    kind: "mint" | "pool";
  } | null;
  generatedAt: string;
}

export interface ReportDetail {
  reportDate: string;
  headline: string;
  overallMetrics: EcosystemOverview;
  macroBackdrop: {
    globalMarketCapUsd: number | null;
    globalCapChange24h: number | null;
    fearAndGreedValue: number | null;
    fearAndGreedLabel: string | null;
  };
  categories: SectorPulseItem[];
  sections: Array<{
    sectionType: "observed_data" | "analytical_interpretation" | "open_questions";
    title: string;
    bodyMarkdown: string;
    linkedSignalIds: number[];
  }>;
  linkedSignals: FeedSignalItem[];
  generatedAt: string;
}

export interface SolanaVerifyResponse {
  verified: boolean;
  network: "mainnet-beta";
  address: string;
  kind: "mint" | "pool";
  existsOnchain: boolean;
  supplyFormatted?: string;
  decimals?: number;
  ownerProgram?: string;
  lamports?: number;
  error?: string;
  checkedAt: string;
}
