import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import { formatUsd, mean, zScore } from "./stats.js";
import type {
  ConfidenceLevel,
  InvestigationContributor,
  InvestigationHistoricalSeries,
  InvestigationMethodology,
  QualityTag,
  ReceiptChip,
  SignalBenchmarkType,
  SignalEntryMetrics,
} from "../../shared/types.js";

export interface DetectedCandidate {
  detectorType: "volume_anomaly" | "category_momentum" | "liquidity_stress";
  plainLabel: string;
  subjectType: "asset" | "category" | "pool";
  subjectId: string;
  title: string;
  summaryRaw: string;
  qualityTag: QualityTag;
  plainQualityTag: string;
  severityScore: number;
  confidence: ConfidenceLevel;
  detectionWindow: string;
  baselineWindow: string;
  receiptMetrics: ReceiptChip[];
  sparkline7d: number[];
  hypothesisText: string;
  benchmarkType: SignalBenchmarkType;
  entryMetrics: SignalEntryMetrics;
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
  methodology: InvestigationMethodology;
  enrichmentTarget: {
    coinId?: string | null;
    solanaMint?: string | null;
    poolAddress?: string | null;
    dexId?: string | null;
    dexName?: string | null;
  };
  solanaAddressToVerify: { address: string; kind: "mint" | "pool" } | null;
}

export async function detectVolumeAnomalies(): Promise<DetectedCandidate[]> {
  const db = getDb();
  const assets = await db
    .select()
    .from(schema.assets)
    .where(eq(schema.assets.isNativeSol, false));

  const candidates: DetectedCandidate[] = [];

  for (const asset of assets) {
    const snapshots = await db
      .select()
      .from(schema.marketSnapshots)
      .where(eq(schema.marketSnapshots.assetId, asset.id))
      .orderBy(desc(schema.marketSnapshots.observedAt))
      .limit(36);

    if (snapshots.length < 6) continue;

    const latest = snapshots[0];
    const currentVol = latest.volume24hUsd;
    if (!Number.isFinite(currentVol) || currentVol <= 0) continue;

    // Deduplicate by UTC day for clean daily baseline
    const dailyMap = new Map<string, { vol: number; price: number }>();
    for (const s of snapshots.slice(1)) {
      const day = s.observedAt.toISOString().slice(0, 10);
      if (!dailyMap.has(day)) {
        dailyMap.set(day, {
          vol: s.volume24hUsd,
          price: s.priceUsd ?? 0,
        });
      }
    }

    const dailyEntries = Array.from(dailyMap.entries()).sort((a, b) =>
      a[0].localeCompare(b[0]),
    );
    if (dailyEntries.length < 5) continue;

    const trailing7d = dailyEntries.slice(-7).map((d) => d[1].vol);
    const trailing30d = dailyEntries.slice(-30).map((d) => d[1].vol);

    const mean7d = mean(trailing7d);
    if (mean7d < 100_000) continue; // Filter illiquid micro-caps

    const ratio7d = currentVol / mean7d;
    const z7d = zScore(currentVol, trailing7d);

    if (z7d < 2.0 || ratio7d < 1.8) continue;

    const mean30d = trailing30d.length >= 14 ? mean(trailing30d) : null;
    const deltaPct = ((currentVol - mean7d) / mean7d) * 100;
    const severityScore = Math.min(98, Math.round(45 + ratio7d * 10 + z7d * 5));
    const confidence: ConfidenceLevel =
      trailing30d.length >= 20 && ratio7d >= 2.2 ? "high" : "medium";

    const todayKey = latest.observedAt.toISOString().slice(0, 10);
    const dates = [...dailyEntries.map((d) => d[0]), todayKey];
    const volumes = [...dailyEntries.map((d) => d[1].vol), currentVol];

    candidates.push({
      detectorType: "volume_anomaly",
      plainLabel: "Unusual Volume",
      subjectType: "asset",
      subjectId: asset.id,
      title: `${asset.name} (${asset.symbol.toUpperCase()}) trading jumped ${ratio7d.toFixed(1)}× above its 7-day normal`,
      summaryRaw: `24h volume reached ${formatUsd(currentVol)} compared to a 7-day average of ${formatUsd(mean7d)} (+${deltaPct.toFixed(0)}%).`,
      qualityTag: "persistent",
      plainQualityTag: "Above normal today",
      severityScore,
      confidence,
      detectionWindow: "Last 24h",
      baselineWindow: `${trailing7d.length}d / ${trailing30d.length}d`,
      receiptMetrics: [
        { label: "Today's Vol", value: formatUsd(currentVol) },
        { label: "7d Normal", value: formatUsd(mean7d) },
        { label: "Pace", value: `${ratio7d.toFixed(1)}× normal` },
        {
          label: "30d Normal",
          value: mean30d ? formatUsd(mean30d) : "Collecting",
        },
      ],
      sparkline7d: volumes.slice(-7),
      hypothesisText: `If ${asset.symbol.toUpperCase()} volume (${ratio7d.toFixed(1)}× normal) reflects sustained accumulation rather than a one-off spike, it should outperform SOL and hold above 1.2× baseline volume over 24h–7d.`,
      benchmarkType: "sol",
      entryMetrics: {
        entryPriceUsd: latest.priceUsd ?? null,
        entrySolPriceUsd: null,
        entryVolume24hUsd: currentVol,
        entryLiquidityUsd: null,
        entrySectorVolume24hUsd: null,
        recordedAt: latest.observedAt.toISOString(),
      },
      evidence: [
        {
          metricName: "24h Trading Volume (USD)",
          observedValue: currentVol,
          baselineValue: mean7d,
          deltaPct,
          zScore: Number(z7d.toFixed(2)),
          sampleSize: trailing7d.length,
          notes: "Compared against trailing 7-day daily mean",
        },
      ],
      contributors: [
        {
          id: asset.id,
          name: asset.name,
          symbol: asset.symbol,
          address: asset.solanaMint ?? undefined,
          volume24hUsd: currentVol,
          sharePct: 100,
          change7dPct: latest.priceChange7d,
        },
      ],
      historicalSeries: {
        dates,
        volumes,
        rolling7dMean: mean7d,
        unitLabel: "USD Volume",
      },
      methodology: {
        formulaSummary: `Triggered because 24h volume (${formatUsd(currentVol)}) was ${ratio7d.toFixed(1)}× the 7-day average (${formatUsd(mean7d)}).`,
        technicalDetails: `Z-score = ${z7d.toFixed(2)} (threshold >= 2.0), Ratio = ${ratio7d.toFixed(2)}x (threshold >= 1.8x), min 7d avg floor = $100K.`,
        endpointsUsed: [
          "/coins/megafilter",
          "/coins/{id}/market_chart",
          "/news",
        ],
        sampleSize: trailing7d.length,
        limitations: [
          "Aggregated volume includes both CEX and Solana DEX activity where listed.",
          "CoinGecko daily chart values may settle for up to 48 hours.",
        ],
      },
      enrichmentTarget: {
        coinId: asset.id,
        solanaMint: asset.solanaMint,
      },
      solanaAddressToVerify: asset.solanaMint
        ? { address: asset.solanaMint, kind: "mint" }
        : null,
    });
  }

  return candidates.sort((a, b) => b.severityScore - a.severityScore).slice(0, 6);
}
