import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import { SOLANA_CATEGORIES } from "../ingestion/assets.js";
import { computeHhi, formatUsd, mean, zScore } from "./stats.js";
import type { DetectedCandidate } from "./volumeAnomaly.js";
import type {
  InvestigationContributor,
  SectorPulseItem,
} from "../../shared/types.js";

export interface CategoryDetectionOutput {
  sectors: SectorPulseItem[];
  candidates: DetectedCandidate[];
}

export async function detectCategoryMomentum(): Promise<CategoryDetectionOutput> {
  const db = getDb();
  const now = new Date();
  const sectors: SectorPulseItem[] = [];
  const candidates: DetectedCandidate[] = [];

  // Native SOL 24h change for relative comparison
  const solSnaps = await db
    .select()
    .from(schema.marketSnapshots)
    .where(eq(schema.marketSnapshots.assetId, "solana"))
    .orderBy(desc(schema.marketSnapshots.observedAt))
    .limit(10);
  const solLatest = solSnaps[0];
  const solChange24h = solLatest?.priceChange24h ?? 0;

  for (const cat of SOLANA_CATEGORIES) {
    const mappings = await db
      .select({
        assetId: schema.assetCategories.assetId,
        name: schema.assets.name,
        symbol: schema.assets.symbol,
        solanaMint: schema.assets.solanaMint,
      })
      .from(schema.assetCategories)
      .innerJoin(
        schema.assets,
        eq(schema.assetCategories.assetId, schema.assets.id),
      )
      .where(eq(schema.assetCategories.categorySlug, cat.slug));

    if (mappings.length === 0) continue;

    let totalVol24h = 0;
    let totalMcap = 0;
    let mcapCovered = 0;
    const dailyTotals = new Map<string, number>();
    const assetContributions: InvestigationContributor[] = [];

    for (const m of mappings) {
      const snaps = await db
        .select()
        .from(schema.marketSnapshots)
        .where(eq(schema.marketSnapshots.assetId, m.assetId))
        .orderBy(desc(schema.marketSnapshots.observedAt))
        .limit(35);

      if (snaps.length === 0) continue;
      const latest = snaps[0];
      const vol = latest.volume24hUsd ?? 0;
      totalVol24h += vol;
      if (latest.marketCapUsd && latest.marketCapUsd > 0) {
        totalMcap += latest.marketCapUsd;
        mcapCovered += 1;
      }

      assetContributions.push({
        id: m.assetId,
        name: m.name,
        symbol: m.symbol,
        address: m.solanaMint ?? undefined,
        volume24hUsd: vol,
        sharePct: 0,
        change7dPct: latest.priceChange7d,
      });

      const seenDays = new Set<string>();
      for (const s of snaps.slice(1)) {
        const day = s.observedAt.toISOString().slice(0, 10);
        if (seenDays.has(day)) continue;
        seenDays.add(day);
        dailyTotals.set(day, (dailyTotals.get(day) ?? 0) + s.volume24hUsd);
      }
    }

    if (totalVol24h <= 0) continue;

    assetContributions.sort((a, b) => b.volume24hUsd - a.volume24hUsd);
    for (const c of assetContributions) {
      c.sharePct = (c.volume24hUsd / totalVol24h) * 100;
    }

    const top3Sum = assetContributions
      .slice(0, 3)
      .reduce((acc, c) => acc + c.volume24hUsd, 0);
    const top10Sum = assetContributions
      .slice(0, 10)
      .reduce((acc, c) => acc + c.volume24hUsd, 0);
    const top3Share = top3Sum / totalVol24h;
    const top10Share = top10Sum / totalVol24h;
    const hhi = computeHhi(assetContributions.map((c) => c.volume24hUsd));

    const sortedDays = Array.from(dailyTotals.entries()).sort((a, b) =>
      a[0].localeCompare(b[0]),
    );
    const trailing7d = sortedDays.slice(-7).map((d) => d[1]);
    const avg7d = trailing7d.length >= 4 ? mean(trailing7d) : null;
    const ratio7d = avg7d && avg7d > 0 ? totalVol24h / avg7d : null;

    const structureLabel =
      top3Share >= 0.75
        ? "Mostly driven by 1–3 tokens"
        : ratio7d && ratio7d >= 1.5
          ? "Most tokens moving together"
          : "Quiet / normal day";

    await db.insert(schema.metricObservations).values({
      scopeType: "category",
      scopeId: cat.slug,
      scopeName: cat.name,
      observedAt: now,
      totalVolume24hUsd: totalVol24h,
      volume7dAvgUsd: avg7d,
      totalMcapUsd: mcapCovered > 0 ? totalMcap : null,
      activeAssetCount: assetContributions.length,
      mcapCoveredCount: mcapCovered,
      top3VolumeShare: top3Share,
      top10VolumeShare: top10Share,
      hhiVolume: hhi,
    });

    sectors.push({
      categorySlug: cat.slug,
      categoryName: cat.name,
      volume24hUsd: totalVol24h,
      volume7dAvgUsd: avg7d,
      volumeRatioVs7d: ratio7d,
      marketCapUsd: mcapCovered > 0 ? totalMcap : null,
      activeAssetCount: assetContributions.length,
      mcapCoveredCount: mcapCovered,
      top3VolumeShare: top3Share,
      hhiVolume: hhi,
      structureLabel,
    });

    // Trigger Sector Heating Up signal if >= 1.5x 7d avg and >= $1M baseline
    if (
      avg7d &&
      avg7d >= 1_000_000 &&
      ratio7d &&
      ratio7d >= 1.5 &&
      assetContributions.length >= 3
    ) {
      const z7d = zScore(totalVol24h, trailing7d);
      const isBroad = top3Share < 0.68 && assetContributions.length >= 4;
      const top3Pct = Math.round(top3Share * 100);
      const deltaPct = ((totalVol24h - avg7d) / avg7d) * 100;
      const todayKey = now.toISOString().slice(0, 10);

      candidates.push({
        detectorType: "category_momentum",
        plainLabel: "Sector Heating Up",
        subjectType: "category",
        subjectId: cat.slug,
        title: `${cat.name} tokens are trading ${ratio7d.toFixed(1)}× more than usual today`,
        summaryRaw: `${assetContributions.length} tracked tokens recorded ${formatUsd(totalVol24h)} in 24h volume (vs ${formatUsd(avg7d)} 7d average; SOL 24h: ${solChange24h >= 0 ? "+" : ""}${solChange24h.toFixed(1)}%). Top 3 tokens account for ${top3Pct}%.`,
        qualityTag: isBroad ? "broad_move" : "concentrated_move",
        plainQualityTag: isBroad
          ? "Most tokens moving"
          : `Driven by Top 3 (${top3Pct}%)`,
        severityScore: Math.min(96, Math.round(50 + ratio7d * 12)),
        confidence: trailing7d.length >= 6 ? "high" : "medium",
        detectionWindow: "Last 24h",
        baselineWindow: `${trailing7d.length}d`,
        receiptMetrics: [
          { label: "Today", value: formatUsd(totalVol24h) },
          { label: "Usual 7d Day", value: formatUsd(avg7d) },
          { label: "Pace", value: `${ratio7d.toFixed(1)}× normal` },
          { label: "Top 3 Share", value: `${top3Pct}%` },
        ],
        sparkline7d: [...trailing7d.slice(-6), totalVol24h],
        hypothesisText: isBroad
          ? `${cat.name} shows broad participation (Top 3 = ${top3Pct}%); if rotation continues, sector volume and constituent tokens should outperform SOL over 24h–7d.`
          : `${cat.name} volume is concentrated in Top 3 tokens (${top3Pct}%); watch whether smaller tokens catch up or activity fades once leaders cool.`,
        benchmarkType: "sol",
        entryMetrics: {
          entryPriceUsd: null,
          entrySolPriceUsd: solLatest?.priceUsd ?? null,
          entryVolume24hUsd: totalVol24h,
          entryLiquidityUsd: null,
          entrySectorVolume24hUsd: totalVol24h,
          recordedAt: now.toISOString(),
        },
        evidence: [
          {
            metricName: "Category 24h Volume (USD)",
            observedValue: totalVol24h,
            baselineValue: avg7d,
            deltaPct,
            zScore: Number(z7d.toFixed(2)),
            sampleSize: trailing7d.length,
            notes: `Aggregated bottom-up across ${assetContributions.length} Solana tokens`,
          },
          {
            metricName: "Top-3 Token Volume Share (%)",
            observedValue: top3Pct,
            baselineValue: null,
            deltaPct: null,
            zScore: null,
            sampleSize: assetContributions.length,
            notes: `HHI concentration = ${hhi.toFixed(3)}`,
          },
        ],
        contributors: assetContributions.slice(0, 10),
        historicalSeries: {
          dates: [...sortedDays.map((d) => d[0]), todayKey],
          volumes: [...sortedDays.map((d) => d[1]), totalVol24h],
          rolling7dMean: avg7d,
          unitLabel: "Category USD Volume",
        },
        methodology: {
          formulaSummary: `Triggered because ${cat.name} 24h volume (${formatUsd(totalVol24h)}) reached ${ratio7d.toFixed(1)}× its 7-day average (${formatUsd(avg7d)}).`,
          technicalDetails: `Bottom-up Solana-only aggregation. Ratio = ${ratio7d.toFixed(2)}x (>= 1.5x), Z-score = ${z7d.toFixed(2)}, Top-3 share = ${top3Pct}%, HHI = ${hhi.toFixed(3)}.`,
          endpointsUsed: [
            "/coins/megafilter",
            "/coins/{id}/market_chart",
            "/coins/markets?ids=solana",
          ],
          sampleSize: assetContributions.length,
          limitations: [
            `Market cap verified for ${mcapCovered} of ${assetContributions.length} tokens in this sector.`,
            "Aggregates tracked top Solana tokens in this CoinGecko category, not every micro-cap token.",
          ],
        },
        enrichmentTarget: {
          coinId: assetContributions[0]?.id ?? null,
          solanaMint: assetContributions[0]?.address ?? null,
        },
        solanaAddressToVerify: assetContributions[0]?.address
          ? { address: assetContributions[0].address, kind: "mint" }
          : null,
      });
    }
  }

  sectors.sort((a, b) => (b.volumeRatioVs7d ?? 0) - (a.volumeRatioVs7d ?? 0));
  return { sectors, candidates };
}
