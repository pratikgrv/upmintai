import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import { getCoinGeckoClient } from "../clients/coingecko.js";
import { generateDailyReportNarrative } from "../clients/aiExplainer.js";
import { getPoolSnapshotCoverageHours } from "../ingestion/pools.js";
import { SOLANA_CATEGORIES } from "../ingestion/assets.js";
import type { EcosystemOverview, SectorPulseItem } from "../../shared/types.js";

export async function generateAndSaveDailyReport(
  reportDate = new Date().toISOString().slice(0, 10),
): Promise<{ reportId: number; reportDate: string }> {
  const db = getDb();
  const cg = getCoinGeckoClient();

  // 1. Ecosystem overview from stored data
  const [solSnap] = await db
    .select()
    .from(schema.marketSnapshots)
    .where(eq(schema.marketSnapshots.assetId, "solana"))
    .orderBy(desc(schema.marketSnapshots.observedAt))
    .limit(1);

  const activeSignals = await db
    .select()
    .from(schema.detectedSignals)
    .where(eq(schema.detectedSignals.status, "active"))
    .orderBy(desc(schema.detectedSignals.severityScore))
    .limit(15);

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

  const coverageHours = await getPoolSnapshotCoverageHours();
  const overallMetrics: EcosystemOverview = {
    solPriceUsd: solSnap?.priceUsd ?? null,
    solChange24h: solSnap?.priceChange24h ?? null,
    solVolume24hUsd: solSnap?.volume24hUsd ?? null,
    activeSignalsCount: activeSignals.length,
    signalBreakdown: {
      sector: activeSignals.filter((s) => s.subjectType === "category").length,
      token: activeSignals.filter((s) => s.subjectType === "asset").length,
      pool: activeSignals.filter((s) => s.subjectType === "pool").length,
    },
    topCategory: sectors[0]
      ? {
          name: sectors[0].categoryName,
          ratioVs7d: sectors[0].volumeRatioVs7d,
          structureLabel: sectors[0].structureLabel,
        }
      : null,
    trackedTokensCount: 0,
    trackedPoolsCount: 0,
    snapshotCoverageHours: coverageHours,
    lastSyncedAt: solSnap?.observedAt.toISOString() ?? null,
  };

  // 2. Macro backdrop (best effort)
  const macroBackdrop: {
    globalMarketCapUsd: number | null;
    globalCapChange24h: number | null;
    fearAndGreedValue: number | null;
    fearAndGreedLabel: string | null;
  } = {
    globalMarketCapUsd: null,
    globalCapChange24h: null,
    fearAndGreedValue: null,
    fearAndGreedLabel: null,
  };

  try {
    const globalRes = await cg.global.get();
    const g = globalRes.data as unknown as {
      total_market_cap?: { usd?: number };
      market_cap_change_percentage_24h_usd?: number;
    };
    macroBackdrop.globalMarketCapUsd = g?.total_market_cap?.usd ?? null;
    macroBackdrop.globalCapChange24h =
      g?.market_cap_change_percentage_24h_usd ?? null;
  } catch {
    // Optional macro context
  }

  // 3. Grounded narrative
  const { narrative, model } = await generateDailyReportNarrative({
    reportDate,
    solPriceUsd: overallMetrics.solPriceUsd,
    solChange24h: overallMetrics.solChange24h,
    sectors,
    topSignals: activeSignals.slice(0, 6).map((s) => ({
      title: s.title,
      plainLabel: s.plainLabel,
      plainQualityTag: s.plainQualityTag,
    })),
  });

  // Upsert report
  await db
    .delete(schema.reports)
    .where(eq(schema.reports.reportDate, reportDate));

  const [reportRow] = await db
    .insert(schema.reports)
    .values({
      reportDate,
      headline: narrative.headline,
      overallMetricsJson: overallMetrics,
      macroBackdropJson: macroBackdrop,
      categorySummaryJson: sectors,
      aiModel: model,
    })
    .returning({ id: schema.reports.id });

  const linkedIds = activeSignals.slice(0, 6).map((s) => s.id);

  await db.insert(schema.reportSections).values([
    {
      reportId: reportRow.id,
      sectionType: "observed_data",
      sortOrder: 1,
      title: "1. What the Numbers Show",
      bodyMarkdown: narrative.observedDataSummary,
      linkedSignalIdsJson: linkedIds,
    },
    {
      reportId: reportRow.id,
      sectionType: "analytical_interpretation",
      sortOrder: 2,
      title: "2. What It Means",
      bodyMarkdown: narrative.analyticalInterpretation,
      linkedSignalIdsJson: linkedIds,
    },
    {
      reportId: reportRow.id,
      sectionType: "open_questions",
      sortOrder: 3,
      title: "3. Things Still Unclear / To Watch",
      bodyMarkdown: narrative.openQuestions.map((q) => `- ${q}`).join("\n"),
      linkedSignalIdsJson: [],
    },
  ]);

  return { reportId: reportRow.id, reportDate };
}
