import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  EcosystemOverview,
  InvestigationAIExplanation,
  InvestigationContributor,
  InvestigationEnrichment,
  InvestigationHistoricalSeries,
  InvestigationMethodology,
  MarketRegimeSummary,
  SectorPulseItem,
  SignalEntryMetrics,
} from "../../shared/types.js";

export const assets = pgTable(
  "assets",
  {
    id: text("id").primaryKey(),
    symbol: text("symbol").notNull(),
    name: text("name").notNull(),
    solanaMint: text("solana_mint"),
    imageUrl: text("image_url"),
    decimals: integer("decimals"),
    isNativeSol: boolean("is_native_sol").notNull().default(false),
    hasSupplyBreakdown: boolean("has_supply_breakdown").notNull().default(false),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("assets_solana_mint_idx").on(t.solanaMint)],
);

export const assetCategories = pgTable(
  "asset_categories",
  {
    assetId: text("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
    categorySlug: text("category_slug").notNull(),
    categoryName: text("category_name").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.assetId, t.categorySlug] }),
    index("asset_categories_slug_idx").on(t.categorySlug),
  ],
);

export const marketSnapshots = pgTable(
  "market_snapshots",
  {
    id: serial("id").primaryKey(),
    assetId: text("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    priceUsd: doublePrecision("price_usd"),
    marketCapUsd: doublePrecision("market_cap_usd"),
    fdvUsd: doublePrecision("fdv_usd"),
    volume24hUsd: doublePrecision("volume_24h_usd").notNull(),
    priceChange1h: doublePrecision("price_change_1h"),
    priceChange24h: doublePrecision("price_change_24h"),
    priceChange7d: doublePrecision("price_change_7d"),
    circulatingSupply: doublePrecision("circulating_supply"),
    source: text("source").notNull(), // "snapshot" | "market_chart_backfill"
  },
  (t) => [
    uniqueIndex("market_snapshots_asset_source_time_uidx").on(
      t.assetId,
      t.source,
      t.observedAt,
    ),
    index("market_snapshots_asset_time_idx").on(t.assetId, t.observedAt),
  ],
);

export const ohlcvRecords = pgTable(
  "ohlcv_records",
  {
    id: serial("id").primaryKey(),
    subjectType: text("subject_type").notNull(), // "asset" | "pool"
    subjectId: text("subject_id").notNull(),
    timeframe: text("timeframe").notNull(), // "1d" | "1h"
    timestamp: timestamp("timestamp", { withTimezone: true }).notNull(),
    open: doublePrecision("open").notNull(),
    high: doublePrecision("high").notNull(),
    low: doublePrecision("low").notNull(),
    close: doublePrecision("close").notNull(),
    volumeUsd: doublePrecision("volume_usd").notNull(),
  },
  (t) => [
    uniqueIndex("ohlcv_records_subject_tf_time_uidx").on(
      t.subjectType,
      t.subjectId,
      t.timeframe,
      t.timestamp,
    ),
  ],
);

export const dexPools = pgTable(
  "dex_pools",
  {
    address: text("address").primaryKey(),
    name: text("name").notNull(),
    dexId: text("dex_id").notNull(),
    dexName: text("dex_name").notNull(),
    baseMint: text("base_mint").notNull(),
    quoteMint: text("quote_mint").notNull(),
    baseAssetId: text("base_asset_id").references(() => assets.id, {
      onDelete: "set null",
    }),
    poolCreatedAt: timestamp("pool_created_at", { withTimezone: true }),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("dex_pools_base_mint_idx").on(t.baseMint)],
);

export const poolSnapshots = pgTable(
  "pool_snapshots",
  {
    id: serial("id").primaryKey(),
    poolAddress: text("pool_address")
      .notNull()
      .references(() => dexPools.address, { onDelete: "cascade" }),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    basePriceUsd: doublePrecision("base_price_usd"),
    reserveInUsd: doublePrecision("reserve_in_usd").notNull(),
    volume5mUsd: doublePrecision("volume_5m_usd").notNull().default(0),
    volume1hUsd: doublePrecision("volume_1h_usd").notNull().default(0),
    volume6hUsd: doublePrecision("volume_6h_usd").notNull().default(0),
    volume24hUsd: doublePrecision("volume_24h_usd").notNull().default(0),
    tx24hBuys: integer("tx_24h_buys").notNull().default(0),
    tx24hSells: integer("tx_24h_sells").notNull().default(0),
    buyers24h: integer("buyers_24h").notNull().default(0),
    sellers24h: integer("sellers_24h").notNull().default(0),
    fdvUsd: doublePrecision("fdv_usd"),
    marketCapUsd: doublePrecision("market_cap_usd"),
  },
  (t) => [
    index("pool_snapshots_pool_time_idx").on(t.poolAddress, t.observedAt),
  ],
);

export const metricObservations = pgTable(
  "metric_observations",
  {
    id: serial("id").primaryKey(),
    scopeType: text("scope_type").notNull(), // "category" | "ecosystem"
    scopeId: text("scope_id").notNull(),
    scopeName: text("scope_name").notNull(),
    observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
    totalVolume24hUsd: doublePrecision("total_volume_24h_usd").notNull(),
    volume7dAvgUsd: doublePrecision("volume_7d_avg_usd"),
    totalMcapUsd: doublePrecision("total_mcap_usd"),
    activeAssetCount: integer("active_asset_count").notNull(),
    mcapCoveredCount: integer("mcap_covered_count").notNull(),
    top3VolumeShare: doublePrecision("top3_volume_share"),
    top10VolumeShare: doublePrecision("top10_volume_share"),
    hhiVolume: doublePrecision("hhi_volume"),
  },
  (t) => [
    index("metric_obs_scope_time_idx").on(
      t.scopeType,
      t.scopeId,
      t.observedAt,
    ),
  ],
);

export const detectedSignals = pgTable(
  "detected_signals",
  {
    id: serial("id").primaryKey(),
    topic: text("topic").notNull().default("market_movements"),
    detectorType: text("detector_type").notNull(),
    plainLabel: text("plain_label").notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    title: text("title").notNull(),
    summaryRaw: text("summary_raw").notNull(),
    qualityTag: text("quality_tag").notNull(),
    plainQualityTag: text("plain_quality_tag").notNull(),
    severityScore: integer("severity_score").notNull(),
    confidence: text("confidence").notNull(),
    detectionWindow: text("detection_window").notNull(),
    baselineWindow: text("baseline_window").notNull(),
    receiptMetricsJson: jsonb("receipt_metrics_json")
      .$type<Array<{ label: string; value: string }>>()
      .notNull(),
    sparkline7dJson: jsonb("sparkline_7d_json").$type<number[]>().notNull(),
    hypothesisText: text("hypothesis_text"),
    benchmarkType: text("benchmark_type"), // "sol" | "sector_median" | "liquidity_retention"
    compositeTagsJson: jsonb("composite_tags_json").$type<string[]>().notNull().default([]),
    entryMetricsJson: jsonb("entry_metrics_json").$type<SignalEntryMetrics | null>(),
    firstDetectedAt: timestamp("first_detected_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    detectedAt: timestamp("detected_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    status: text("status").notNull().default("active"),
  },
  (t) => [
    index("detected_signals_topic_status_idx").on(
      t.topic,
      t.status,
      t.detectedAt,
    ),
  ],
);

export const signalEvidence = pgTable(
  "signal_evidence",
  {
    id: serial("id").primaryKey(),
    signalId: integer("signal_id")
      .notNull()
      .references(() => detectedSignals.id, { onDelete: "cascade" }),
    metricName: text("metric_name").notNull(),
    observedValue: doublePrecision("observed_value").notNull(),
    baselineValue: doublePrecision("baseline_value"),
    deltaPct: doublePrecision("delta_pct"),
    zScore: doublePrecision("z_score"),
    sampleSize: integer("sample_size"),
    notes: text("notes"),
  },
  (t) => [index("signal_evidence_signal_idx").on(t.signalId)],
);

export const investigations = pgTable("investigations", {
  id: serial("id").primaryKey(),
  signalId: integer("signal_id")
    .notNull()
    .unique()
    .references(() => detectedSignals.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  headline: text("headline").notNull(),
  contributorsJson: jsonb("contributors_json")
    .$type<InvestigationContributor[]>()
    .notNull(),
  historicalSeriesJson: jsonb("historical_series_json")
    .$type<InvestigationHistoricalSeries>()
    .notNull(),
  enrichmentJson: jsonb("enrichment_json")
    .$type<InvestigationEnrichment>()
    .notNull(),
  methodologyJson: jsonb("methodology_json")
    .$type<InvestigationMethodology>()
    .notNull(),
  aiExplanationJson: jsonb("ai_explanation_json")
    .$type<InvestigationAIExplanation>()
    .notNull(),
  solanaAddress: text("solana_address"),
  solanaAddressKind: text("solana_address_kind"), // "mint" | "pool"
  aiModel: text("ai_model").notNull(),
  generatedAt: timestamp("generated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const reports = pgTable("reports", {
  id: serial("id").primaryKey(),
  reportDate: text("report_date").notNull().unique(), // YYYY-MM-DD
  headline: text("headline").notNull(),
  overallMetricsJson: jsonb("overall_metrics_json")
    .$type<EcosystemOverview>()
    .notNull(),
  macroBackdropJson: jsonb("macro_backdrop_json")
    .$type<{
      globalMarketCapUsd: number | null;
      globalCapChange24h: number | null;
      fearAndGreedValue: number | null;
      fearAndGreedLabel: string | null;
    }>()
    .notNull(),
  categorySummaryJson: jsonb("category_summary_json")
    .$type<SectorPulseItem[]>()
    .notNull(),
  aiModel: text("ai_model").notNull(),
  generatedAt: timestamp("generated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const reportSections = pgTable(
  "report_sections",
  {
    id: serial("id").primaryKey(),
    reportId: integer("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    sectionType: text("section_type").notNull(), // "observed_data" | "analytical_interpretation" | "open_questions"
    sortOrder: integer("sort_order").notNull(),
    title: text("title").notNull(),
    bodyMarkdown: text("body_markdown").notNull(),
    linkedSignalIdsJson: jsonb("linked_signal_ids_json")
      .$type<number[]>()
      .notNull(),
  },
  (t) => [index("report_sections_report_idx").on(t.reportId, t.sortOrder)],
);

export const ingestionRuns = pgTable("ingestion_runs", {
  id: serial("id").primaryKey(),
  jobName: text("job_name").notNull(),
  status: text("status").notNull(), // "running" | "completed" | "failed"
  recordsWritten: integer("records_written").notNull().default(0),
  apiCallsEstimated: integer("api_calls_estimated").notNull().default(0),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const marketRegimes = pgTable(
  "market_regimes",
  {
    id: serial("id").primaryKey(),
    observedAt: timestamp("observed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    totalMcapUsd: doublePrecision("total_mcap_usd"),
    totalMcapChange24hPct: doublePrecision("total_mcap_change_24h_pct"),
    totalVolume24hUsd: doublePrecision("total_volume_24h_usd"),
    btcDominancePct: doublePrecision("btc_dominance_pct"),
    ethDominancePct: doublePrecision("eth_dominance_pct"),
    solDominancePct: doublePrecision("sol_dominance_pct"),
    btcPriceUsd: doublePrecision("btc_price_usd"),
    btcChange24hPct: doublePrecision("btc_change_24h_pct"),
    ethPriceUsd: doublePrecision("eth_price_usd"),
    ethChange24hPct: doublePrecision("eth_change_24h_pct"),
    solPriceUsd: doublePrecision("sol_price_usd"),
    solChange24hPct: doublePrecision("sol_change_24h_pct"),
    solVsBtc24hPct: doublePrecision("sol_vs_btc_24h_pct"),
    solVsEth24hPct: doublePrecision("sol_vs_eth_24h_pct"),
    globalStateLabel: text("global_state_label").notNull(),
    globalStateSummary: text("global_state_summary").notNull(),
    solanaStateLabel: text("solana_state_label").notNull(),
    solanaStateSummary: text("solana_state_summary").notNull(),
    seriesJson: jsonb("series_json").$type<MarketRegimeSummary["solVsBenchmarksSeries"] | null>(),
  },
  (t) => [index("market_regimes_observed_idx").on(t.observedAt)],
);

export const signalOutcomes = pgTable(
  "signal_outcomes",
  {
    id: serial("id").primaryKey(),
    signalId: integer("signal_id")
      .notNull()
      .references(() => detectedSignals.id, { onDelete: "cascade" }),
    window: text("window").notNull(), // "1h" | "6h" | "24h" | "7d" | "30d"
    evaluatedAt: timestamp("evaluated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    assetReturnPct: doublePrecision("asset_return_pct"),
    benchmarkReturnPct: doublePrecision("benchmark_return_pct"),
    excessReturnPct: doublePrecision("excess_return_pct"),
    volumePersistenceRatio: doublePrecision("volume_persistence_ratio"),
    liquidityRetentionPct: doublePrecision("liquidity_retention_pct"),
    verdict: text("verdict").notNull(), // "confirmed" | "mixed" | "invalidated"
    notes: text("notes"),
  },
  (t) => [
    uniqueIndex("signal_outcomes_signal_window_uidx").on(t.signalId, t.window),
    index("signal_outcomes_verdict_idx").on(t.verdict, t.evaluatedAt),
  ],
);
