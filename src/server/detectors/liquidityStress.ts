import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import { getPoolSnapshotCoverageHours } from "../ingestion/pools.js";
import { formatUsd } from "./stats.js";
import type { DetectedCandidate } from "./volumeAnomaly.js";
import type { InvestigationContributor } from "../../shared/types.js";

// Exclude wrapped native SOL and major stablecoins from long-tail pool stress alerts
const EXCLUDED_BASE_MINTS = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);

interface PoolWithLatest {
  pool: typeof schema.dexPools.$inferSelect;
  snaps: Array<typeof schema.poolSnapshots.$inferSelect>;
}

export async function detectLiquidityStress(): Promise<DetectedCandidate[]> {
  const db = getDb();
  const pools = await db.select().from(schema.dexPools).limit(150);
  const coverageHours = await getPoolSnapshotCoverageHours();

  // Group pools by baseMint so liquidity reflects total depth available to routers like Jupiter
  const byBaseMint = new Map<string, PoolWithLatest[]>();

  for (const pool of pools) {
    if (!pool.baseMint || EXCLUDED_BASE_MINTS.has(pool.baseMint)) continue;

    const snaps = await db
      .select()
      .from(schema.poolSnapshots)
      .where(eq(schema.poolSnapshots.poolAddress, pool.address))
      .orderBy(desc(schema.poolSnapshots.observedAt))
      .limit(24);

    if (snaps.length === 0) continue;
    const list = byBaseMint.get(pool.baseMint) ?? [];
    list.push({ pool, snaps });
    byBaseMint.set(pool.baseMint, list);
  }

  const candidates: DetectedCandidate[] = [];

  for (const [baseMint, group] of byBaseMint.entries()) {
    let totalReserve = 0;
    let totalVol24h = 0;
    let totalVol1h = 0;
    let totalBuyers = 0;
    let totalSellers = 0;
    let oldestReserveSum = 0;
    let maxSpanHours = 0;
    let maxSnaps = 0;

    // Sort pools in this token group by 24h volume descending
    group.sort(
      (a, b) =>
        (b.snaps[0]?.volume24hUsd ?? 0) - (a.snaps[0]?.volume24hUsd ?? 0),
    );

    for (const { snaps } of group) {
      const latest = snaps[0];
      totalReserve += latest.reserveInUsd;
      totalVol24h += latest.volume24hUsd;
      totalVol1h += latest.volume1hUsd;
      totalBuyers += latest.buyers24h;
      totalSellers += latest.sellers24h;
      maxSnaps = Math.max(maxSnaps, snaps.length);

      const oldest = snaps[snaps.length - 1];
      const span =
        (latest.observedAt.getTime() - oldest.observedAt.getTime()) /
        (1000 * 60 * 60);
      if (span > maxSpanHours) maxSpanHours = span;
      oldestReserveSum += oldest.reserveInUsd;
    }

    if (totalReserve < 25_000 || totalVol24h < 50_000) continue;

    const combinedVlr = totalVol24h / totalReserve;
    if (combinedVlr < 5.0) continue;

    const accel1h = (totalVol1h * 24) / Math.max(totalVol24h, 1);
    const has20hHistory = maxSpanHours >= 20 && oldestReserveSum > 0;
    const reserveDeltaPct = has20hHistory
      ? ((totalReserve - oldestReserveSum) / oldestReserveSum) * 100
      : null;

    const lead = group[0];
    const tokenLabel = lead.pool.name.split("/")[0]?.trim() || baseMint.slice(0, 6);
    const poolCount = group.length;

    const contributors: InvestigationContributor[] = group.map(({ pool, snaps }) => {
      const latest = snaps[0];
      return {
        id: pool.address,
        name: `${pool.name} (${pool.dexName})`,
        address: pool.address,
        volume24hUsd: latest.volume24hUsd,
        sharePct: totalVol24h > 0 ? (latest.volume24hUsd / totalVol24h) * 100 : 0,
        liquidityUsd: latest.reserveInUsd,
        buyers24h: latest.buyers24h,
        sellers24h: latest.sellers24h,
      };
    });

    const leadOrderedSnaps = [...lead.snaps].reverse();
    const dates = leadOrderedSnaps.map(
      (s) => s.observedAt.toISOString().slice(11, 16) + " UTC",
    );
    const volumes = leadOrderedSnaps.map((s) => s.volume24hUsd);

    const severityScore = Math.min(
      95,
      Math.round(
        45 + Math.min(combinedVlr, 20) * 2 + (accel1h >= 1.2 ? 10 : 0),
      ),
    );

    candidates.push({
      detectorType: "liquidity_stress",
      plainLabel: "Heavy Trading, Thin Pool",
      subjectType: "pool",
      subjectId: baseMint,
      title: `${tokenLabel} traded ${combinedVlr.toFixed(1)}× its combined DEX liquidity across ${poolCount} ${poolCount === 1 ? "pool" : "pools"}`,
      summaryRaw: `${formatUsd(totalVol24h)} changed hands across ${poolCount} tracked ${poolCount === 1 ? "pool" : "pools"} holding ${formatUsd(totalReserve)} total liquidity (${totalBuyers} buyers / ${totalSellers} sellers).`,
      qualityTag: "high_turnover",
      plainQualityTag: "Watch slippage",
      severityScore,
      confidence: has20hHistory ? "high" : "medium",
      detectionWindow: "Last 24h",
      baselineWindow: has20hHistory
        ? `${Math.round(maxSpanHours)}h snapshots`
        : "Across tracked DEX pools",
      receiptMetrics: [
        { label: "24h DEX Vol", value: formatUsd(totalVol24h) },
        { label: "Total Liquidity", value: formatUsd(totalReserve) },
        { label: "Vol vs Liquidity", value: `${combinedVlr.toFixed(1)}×` },
        { label: "Tracked Pools", value: `${poolCount}` },
      ],
      sparkline7d: volumes.slice(-7),
      hypothesisText: `${tokenLabel} is trading ${combinedVlr.toFixed(1)}× its tracked DEX liquidity; watch whether LPs add depth to stabilize execution or whether volume cools and liquidity drops over 24h.`,
      benchmarkType: "liquidity_retention",
      entryMetrics: {
        entryPriceUsd: lead.snaps[0]?.basePriceUsd ?? null,
        entrySolPriceUsd: null,
        entryVolume24hUsd: totalVol24h,
        entryLiquidityUsd: totalReserve,
        entrySectorVolume24hUsd: null,
        recordedAt: (lead.snaps[0]?.observedAt ?? new Date()).toISOString(),
      },
      evidence: [
        {
          metricName: "Combined 24h Volume-to-Liquidity Ratio",
          observedValue: Number(combinedVlr.toFixed(2)),
          baselineValue: 1.0,
          deltaPct: null,
          zScore: null,
          sampleSize: poolCount,
          notes: `${formatUsd(totalVol24h)} total 24h volume / ${formatUsd(totalReserve)} total liquidity across ${poolCount} pool(s)`,
        },
        {
          metricName: "1h Trading Pace vs 24h Average",
          observedValue: Number(accel1h.toFixed(2)),
          baselineValue: 1.0,
          deltaPct: Number(((accel1h - 1) * 100).toFixed(1)),
          zScore: null,
          sampleSize: 1,
          notes: "Values > 1.0x mean last hour was busier than the 24h average",
        },
        ...(reserveDeltaPct !== null
          ? [
              {
                metricName: "Combined Liquidity Change (Stored Snapshots)",
                observedValue: totalReserve,
                baselineValue: oldestReserveSum,
                deltaPct: Number(reserveDeltaPct.toFixed(1)),
                zScore: null,
                sampleSize: maxSnaps,
                notes: `Measured across ${Math.round(maxSpanHours)}h of stored snapshots`,
              },
            ]
          : []),
      ],
      contributors,
      historicalSeries: {
        dates,
        volumes,
        unitLabel: `${lead.pool.name} 24h Rolling Volume (USD)`,
      },
      methodology: {
        formulaSummary: `Triggered because combined 24h DEX volume for ${tokenLabel} (${formatUsd(totalVol24h)}) was ${combinedVlr.toFixed(1)}× its total tracked liquidity (${formatUsd(totalReserve)}) across ${poolCount} pool(s).`,
        technicalDetails: `Grouped by baseMint (excluding SOL/USDC/USDT). Combined VLR = ${combinedVlr.toFixed(2)}x (>= 5.0x), 1h pace = ${accel1h.toFixed(2)}x, min total reserve = $25K, min total volume = $50K.`,
        endpointsUsed: [
          "/onchain/pools/megafilter",
          "/onchain/networks/solana/pools/{address}/liquidity_events",
          "/onchain/networks/solana/tokens/{address}/top_traders",
        ],
        sampleSize: poolCount,
        limitations: [
          has20hHistory
            ? `Combined liquidity tracked across ${Math.round(maxSpanHours)}h of stored snapshots.`
            : `Pool liquidity history is still collecting (${coverageHours}h recorded so far); historical liquidity change is not claimed yet.`,
          "Includes top tracked Solana DEX pools from CoinGecko; smaller unindexed pools may exist.",
          "High volume relative to liquidity flags slippage sensitivity, not proof of manipulation.",
        ],
      },
      enrichmentTarget: {
        coinId: lead.pool.baseAssetId,
        solanaMint: baseMint,
        poolAddress: lead.pool.address,
        dexId: lead.pool.dexId,
        dexName: lead.pool.dexName,
      },
      solanaAddressToVerify: { address: baseMint, kind: "mint" },
    });
  }

  return candidates.sort((a, b) => b.severityScore - a.severityScore).slice(0, 8);
}
