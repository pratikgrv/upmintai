import { and, asc, desc, eq, gte } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import type {
  DetectorType,
  OutcomeVerdict,
  OutcomeWindow,
  SignalEntryMetrics,
} from "../../shared/types.js";

const OUTCOME_WINDOWS: Array<{ window: OutcomeWindow; ms: number }> = [
  { window: "1h", ms: 1 * 3600_000 },
  { window: "6h", ms: 6 * 3600_000 },
  { window: "24h", ms: 24 * 3600_000 },
  { window: "7d", ms: 7 * 24 * 3600_000 },
  { window: "30d", ms: 30 * 24 * 3600_000 },
];

export interface GradeOutcomeInput {
  detectorType: DetectorType;
  excessReturnPct: number | null;
  volumePersistenceRatio: number | null;
  liquidityRetentionPct: number | null;
}

export function gradeOutcome(input: GradeOutcomeInput): {
  verdict: OutcomeVerdict;
  notes: string;
} {
  const {
    detectorType,
    excessReturnPct,
    volumePersistenceRatio,
    liquidityRetentionPct,
  } = input;

  if (detectorType === "liquidity_stress") {
    if (
      liquidityRetentionPct !== null &&
      liquidityRetentionPct >= 95 &&
      (volumePersistenceRatio === null || volumePersistenceRatio >= 0.7)
    ) {
      return {
        verdict: "confirmed",
        notes: `Liquidity retained (${liquidityRetentionPct.toFixed(0)}%) with sustained trading activity.`,
      };
    }
    if (liquidityRetentionPct !== null && liquidityRetentionPct < 80) {
      return {
        verdict: "invalidated",
        notes: `Pool liquidity declined to ${liquidityRetentionPct.toFixed(0)}% of entry depth.`,
      };
    }
    return {
      verdict: "mixed",
      notes: "Liquidity and turnover shifted moderately without a clear expansion or drain.",
    };
  }

  if (detectorType === "category_momentum") {
    if (volumePersistenceRatio !== null && volumePersistenceRatio >= 0.85) {
      return {
        verdict: "confirmed",
        notes: `Sector volume persisted at ${(volumePersistenceRatio * 100).toFixed(0)}% of trigger level.`,
      };
    }
    if (volumePersistenceRatio !== null && volumePersistenceRatio < 0.5) {
      return {
        verdict: "invalidated",
        notes: `Sector volume cooled to ${(volumePersistenceRatio * 100).toFixed(0)}% of trigger level.`,
      };
    }
    return {
      verdict: "mixed",
      notes: "Sector activity moderated relative to trigger.",
    };
  }

  // volume_anomaly
  if (
    (excessReturnPct !== null && excessReturnPct >= 2.0) ||
    (volumePersistenceRatio !== null &&
      volumePersistenceRatio >= 0.9 &&
      (excessReturnPct === null || excessReturnPct >= 0))
  ) {
    return {
      verdict: "confirmed",
      notes:
        excessReturnPct !== null
          ? `Outperformed SOL by +${excessReturnPct.toFixed(1)}% with sustained activity.`
          : "Volume remained elevated near trigger levels.",
    };
  }
  if (excessReturnPct !== null && excessReturnPct <= -3.0) {
    return {
      verdict: "invalidated",
      notes: `Underperformed SOL by ${excessReturnPct.toFixed(1)}% after the volume spike.`,
    };
  }
  return {
    verdict: "mixed",
    notes: "Performance and volume were mixed relative to SOL.",
  };
}

export interface EvaluateOutcomesResult {
  signalsChecked: number;
  outcomesRecorded: number;
}

export async function evaluateSignalOutcomes(): Promise<EvaluateOutcomesResult> {
  const db = getDb();
  const now = Date.now();

  const signals = await db
    .select()
    .from(schema.detectedSignals)
    .orderBy(desc(schema.detectedSignals.firstDetectedAt))
    .limit(200);

  let outcomesRecorded = 0;

  for (const sig of signals) {
    const entry = sig.entryMetricsJson as SignalEntryMetrics | null;
    if (!entry) continue;

    const existing = await db
      .select({ window: schema.signalOutcomes.window })
      .from(schema.signalOutcomes)
      .where(eq(schema.signalOutcomes.signalId, sig.id));
    const recordedSet = new Set(existing.map((e) => e.window));

    const t0 = sig.firstDetectedAt.getTime();

    for (const { window, ms } of OUTCOME_WINDOWS) {
      if (recordedSet.has(window)) continue;
      if (now < t0 + ms) continue;

      const targetDate = new Date(t0 + ms);

      // Earliest SOL snapshot at or after checkpoint (strictly time-aligned)
      const [solAtTarget] = await db
        .select()
        .from(schema.marketSnapshots)
        .where(
          and(
            eq(schema.marketSnapshots.assetId, "solana"),
            gte(schema.marketSnapshots.observedAt, targetDate),
          ),
        )
        .orderBy(asc(schema.marketSnapshots.observedAt))
        .limit(1);

      const benchmarkReturnPct =
        entry.entrySolPriceUsd &&
        entry.entrySolPriceUsd > 0 &&
        solAtTarget?.priceUsd
          ? ((solAtTarget.priceUsd - entry.entrySolPriceUsd) /
              entry.entrySolPriceUsd) *
            100
          : null;

      let assetReturnPct: number | null = null;
      let volumePersistenceRatio: number | null = null;
      let liquidityRetentionPct: number | null = null;

      if (sig.subjectType === "asset") {
        const [assetAtTarget] = await db
          .select()
          .from(schema.marketSnapshots)
          .where(
            and(
              eq(schema.marketSnapshots.assetId, sig.subjectId),
              gte(schema.marketSnapshots.observedAt, targetDate),
            ),
          )
          .orderBy(asc(schema.marketSnapshots.observedAt))
          .limit(1);

        if (!assetAtTarget) continue;

        if (
          entry.entryPriceUsd &&
          entry.entryPriceUsd > 0 &&
          assetAtTarget.priceUsd
        ) {
          assetReturnPct =
            ((assetAtTarget.priceUsd - entry.entryPriceUsd) /
              entry.entryPriceUsd) *
            100;
        }
        if (entry.entryVolume24hUsd && entry.entryVolume24hUsd > 0) {
          volumePersistenceRatio =
            assetAtTarget.volume24hUsd / entry.entryVolume24hUsd;
        }
      } else if (sig.subjectType === "category") {
        const [catAtTarget] = await db
          .select()
          .from(schema.metricObservations)
          .where(
            and(
              eq(schema.metricObservations.scopeType, "category"),
              eq(schema.metricObservations.scopeId, sig.subjectId),
              gte(schema.metricObservations.observedAt, targetDate),
            ),
          )
          .orderBy(asc(schema.metricObservations.observedAt))
          .limit(1);

        if (!catAtTarget) continue;

        if (entry.entrySectorVolume24hUsd && entry.entrySectorVolume24hUsd > 0) {
          volumePersistenceRatio =
            catAtTarget.totalVolume24hUsd / entry.entrySectorVolume24hUsd;
        }
      } else if (sig.subjectType === "pool") {
        const pools = await db
          .select({ address: schema.dexPools.address })
          .from(schema.dexPools)
          .where(eq(schema.dexPools.baseMint, sig.subjectId));

        if (pools.length === 0) continue;

        let totalReserve = 0;
        let totalVol = 0;
        let leadPrice: number | null = null;
        let foundAny = false;

        for (const p of pools) {
          const [snap] = await db
            .select()
            .from(schema.poolSnapshots)
            .where(
              and(
                eq(schema.poolSnapshots.poolAddress, p.address),
                gte(schema.poolSnapshots.observedAt, targetDate),
              ),
            )
            .orderBy(asc(schema.poolSnapshots.observedAt))
            .limit(1);
          if (!snap) continue;
          foundAny = true;
          totalReserve += snap.reserveInUsd;
          totalVol += snap.volume24hUsd;
          if (leadPrice === null && snap.basePriceUsd) {
            leadPrice = snap.basePriceUsd;
          }
        }

        if (!foundAny) continue;

        if (entry.entryPriceUsd && entry.entryPriceUsd > 0 && leadPrice) {
          assetReturnPct =
            ((leadPrice - entry.entryPriceUsd) / entry.entryPriceUsd) * 100;
        }
        if (entry.entryVolume24hUsd && entry.entryVolume24hUsd > 0) {
          volumePersistenceRatio = totalVol / entry.entryVolume24hUsd;
        }
        if (entry.entryLiquidityUsd && entry.entryLiquidityUsd > 0) {
          liquidityRetentionPct = (totalReserve / entry.entryLiquidityUsd) * 100;
        }
      }

      const excessReturnPct =
        assetReturnPct !== null && benchmarkReturnPct !== null
          ? Number((assetReturnPct - benchmarkReturnPct).toFixed(2))
          : null;

      const { verdict, notes } = gradeOutcome({
        detectorType: sig.detectorType as DetectorType,
        excessReturnPct,
        volumePersistenceRatio,
        liquidityRetentionPct,
      });

      await db
        .insert(schema.signalOutcomes)
        .values({
          signalId: sig.id,
          window,
          evaluatedAt: new Date(),
          assetReturnPct:
            assetReturnPct !== null ? Number(assetReturnPct.toFixed(2)) : null,
          benchmarkReturnPct:
            benchmarkReturnPct !== null
              ? Number(benchmarkReturnPct.toFixed(2))
              : null,
          excessReturnPct,
          volumePersistenceRatio:
            volumePersistenceRatio !== null
              ? Number(volumePersistenceRatio.toFixed(2))
              : null,
          liquidityRetentionPct:
            liquidityRetentionPct !== null
              ? Number(liquidityRetentionPct.toFixed(1))
              : null,
          verdict,
          notes,
        })
        .onConflictDoNothing();

      outcomesRecorded += 1;
    }
  }

  return { signalsChecked: signals.length, outcomesRecorded };
}
