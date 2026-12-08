import { Router } from "express";
import { and, count, desc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import { feedQuerySchema } from "../../shared/schemas.js";
import { SOLANA_CATEGORIES } from "../ingestion/assets.js";
import { getPoolSnapshotCoverageHours } from "../ingestion/pools.js";
import { getLatestMarketRegime } from "../detectors/macroState.js";
import type {
  ConfidenceLevel,
  DetectorType,
  FeedResponse,
  FeedSignalItem,
  OutcomeVerdict,
  OutcomeWindow,
  QualityTag,
  SectorPulseItem,
  SignalBenchmarkType,
  SignalOutcomeItem,
  SubjectType,
  TopicType,
} from "../../shared/types.js";

export const feedRouter = Router();

feedRouter.get("/", async (req, res) => {
  const query = feedQuerySchema.parse(req.query);
  const db = getDb();

  // 1. SOL Benchmark
  const [solSnap] = await db
    .select()
    .from(schema.marketSnapshots)
    .where(eq(schema.marketSnapshots.assetId, "solana"))
    .orderBy(desc(schema.marketSnapshots.observedAt))
    .limit(1);

  const [assetCount] = await db
    .select({ value: count() })
    .from(schema.assets);
  const [poolCount] = await db
    .select({ value: count() })
    .from(schema.dexPools);

  const [latestRun] = await db
    .select({ finishedAt: schema.ingestionRuns.finishedAt })
    .from(schema.ingestionRuns)
    .where(eq(schema.ingestionRuns.status, "completed"))
    .orderBy(desc(schema.ingestionRuns.finishedAt))
    .limit(1);

  const coverageHours = await getPoolSnapshotCoverageHours();
  const marketRegime = await getLatestMarketRegime();

  const allOutcomes = await db
    .select()
    .from(schema.signalOutcomes)
    .orderBy(desc(schema.signalOutcomes.evaluatedAt));
  const latestOutcomeBySignal = new Map<number, SignalOutcomeItem>();
  const gradedSignalsSet = new Set<number>();
  let confirmedCount = 0;

  for (const o of allOutcomes) {
    if (!latestOutcomeBySignal.has(o.signalId)) {
      latestOutcomeBySignal.set(o.signalId, {
        window: o.window as OutcomeWindow,
        evaluatedAt: o.evaluatedAt.toISOString(),
        assetReturnPct: o.assetReturnPct,
        benchmarkReturnPct: o.benchmarkReturnPct,
        excessReturnPct: o.excessReturnPct,
        volumePersistenceRatio: o.volumePersistenceRatio,
        liquidityRetentionPct: o.liquidityRetentionPct,
        verdict: o.verdict as OutcomeVerdict,
        notes: o.notes,
      });
    }
    if (!gradedSignalsSet.has(o.signalId)) {
      gradedSignalsSet.add(o.signalId);
      if (o.verdict === "confirmed") confirmedCount += 1;
    }
  }

  // 2. Latest Sector Pulse observations
  const sectors: SectorPulseItem[] = [];
  for (const cat of SOLANA_CATEGORIES) {
    const [obs] = await db
      .select()
      .from(schema.metricObservations)
      .where(eq(schema.metricObservations.scopeId, cat.slug))
      .orderBy(desc(schema.metricObservations.observedAt))
      .limit(1);
    if (!obs) continue;
    const ratio =
      obs.volume7dAvgUsd && obs.volume7dAvgUsd > 0
        ? obs.totalVolume24hUsd / obs.volume7dAvgUsd
        : null;
    const top3 = obs.top3VolumeShare ?? 0;
    sectors.push({
      categorySlug: obs.scopeId,
      categoryName: obs.scopeName,
      volume24hUsd: obs.totalVolume24hUsd,
      volume7dAvgUsd: obs.volume7dAvgUsd,
      volumeRatioVs7d: ratio,
      marketCapUsd: obs.totalMcapUsd,
      activeAssetCount: obs.activeAssetCount,
      mcapCoveredCount: obs.mcapCoveredCount,
      top3VolumeShare: obs.top3VolumeShare,
      hhiVolume: obs.hhiVolume,
      structureLabel:
        top3 >= 0.75
          ? "Mostly driven by 1–3 tokens"
          : ratio && ratio >= 1.5
            ? "Most tokens moving together"
            : "Quiet / normal day",
    });
  }
  sectors.sort((a, b) => (b.volumeRatioVs7d ?? 0) - (a.volumeRatioVs7d ?? 0));

  // 3. Signals joined with Investigation slug
  const conditions = [
    eq(schema.detectedSignals.status, "active"),
    eq(schema.detectedSignals.topic, query.topic),
  ];
  if (query.detector) {
    conditions.push(eq(schema.detectedSignals.detectorType, query.detector));
  }
  if (query.quality) {
    conditions.push(eq(schema.detectedSignals.qualityTag, query.quality));
  }

  const rows = await db
    .select({
      signal: schema.detectedSignals,
      slug: schema.investigations.slug,
    })
    .from(schema.detectedSignals)
    .innerJoin(
      schema.investigations,
      eq(schema.detectedSignals.id, schema.investigations.signalId),
    )
    .where(and(...conditions))
    .orderBy(desc(schema.detectedSignals.severityScore))
    .limit(query.limit);

  const assetCatRows = await db
    .select({
      assetId: schema.assetCategories.assetId,
      categorySlug: schema.assetCategories.categorySlug,
    })
    .from(schema.assetCategories);
  const sectorSlugsByAsset = new Map<string, string[]>();
  for (const r of assetCatRows) {
    const list = sectorSlugsByAsset.get(r.assetId) ?? [];
    list.push(r.categorySlug);
    sectorSlugsByAsset.set(r.assetId, list);
  }

  const poolRows = await db
    .select({
      baseMint: schema.dexPools.baseMint,
      baseAssetId: schema.dexPools.baseAssetId,
    })
    .from(schema.dexPools);
  const assetIdByMint = new Map<string, string>();
  for (const p of poolRows) {
    if (p.baseAssetId && !assetIdByMint.has(p.baseMint)) {
      assetIdByMint.set(p.baseMint, p.baseAssetId);
    }
  }

  const signals: FeedSignalItem[] = rows.map(({ signal, slug }) => ({
    id: signal.id,
    slug,
    topic: signal.topic as TopicType,
    detectorType: signal.detectorType as DetectorType,
    plainLabel: signal.plainLabel,
    subjectType: signal.subjectType as SubjectType,
    subjectId: signal.subjectId,
    title: signal.title,
    summary: signal.summaryRaw,
    qualityTag: signal.qualityTag as QualityTag,
    plainQualityTag: signal.plainQualityTag,
    severityScore: signal.severityScore,
    confidence: signal.confidence as ConfidenceLevel,
    detectionWindow: signal.detectionWindow,
    baselineWindow: signal.baselineWindow,
    detectedAt: signal.detectedAt.toISOString(),
    receiptMetrics: signal.receiptMetricsJson,
    sparkline7d: signal.sparkline7dJson,
    hypothesisText: signal.hypothesisText,
    benchmarkType: signal.benchmarkType as SignalBenchmarkType | null,
    compositeTags: signal.compositeTagsJson ?? [],
    sectorSlugs:
      signal.subjectType === "category"
        ? [signal.subjectId]
        : signal.subjectType === "asset"
          ? (sectorSlugsByAsset.get(signal.subjectId) ?? [])
          : signal.subjectType === "pool"
            ? (() => {
                const assetId = assetIdByMint.get(signal.subjectId);
                return assetId ? (sectorSlugsByAsset.get(assetId) ?? []) : [];
              })()
            : [],
    latestOutcome: latestOutcomeBySignal.get(signal.id) ?? null,
  }));

  const totalGraded = gradedSignalsSet.size;
  const payload: FeedResponse = {
    ecosystemOverview: {
      solPriceUsd: solSnap?.priceUsd ?? null,
      solChange24h: solSnap?.priceChange24h ?? null,
      solVolume24hUsd: solSnap?.volume24hUsd ?? null,
      activeSignalsCount: signals.length,
      signalBreakdown: {
        sector: signals.filter((s) => s.subjectType === "category").length,
        token: signals.filter((s) => s.subjectType === "asset").length,
        pool: signals.filter((s) => s.subjectType === "pool").length,
      },
      topCategory: sectors[0]
        ? {
            name: sectors[0].categoryName,
            ratioVs7d: sectors[0].volumeRatioVs7d,
            structureLabel: sectors[0].structureLabel,
          }
        : null,
      trackedTokensCount: assetCount?.value ?? 0,
      trackedPoolsCount: poolCount?.value ?? 0,
      snapshotCoverageHours: coverageHours,
      lastSyncedAt: latestRun?.finishedAt?.toISOString() ?? null,
    },
    marketRegime,
    trackRecordSummary: {
      totalGraded,
      confirmedCount,
      hitRatePct:
        totalGraded > 0
          ? Number(((confirmedCount / totalGraded) * 100).toFixed(1))
          : null,
    },
    sectors,
    signals,
  };

  res.json(payload);
});
