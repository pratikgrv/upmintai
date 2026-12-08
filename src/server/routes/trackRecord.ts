import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import type {
  ConfidenceLevel,
  DetectorType,
  FeedSignalItem,
  OutcomeVerdict,
  OutcomeWindow,
  QualityTag,
  SignalBenchmarkType,
  SignalOutcomeItem,
  SubjectType,
  TopicType,
  TrackRecordResponse,
} from "../../shared/types.js";

export const trackRecordRouter = Router();

const DETECTOR_LABELS: Record<DetectorType, string> = {
  category_momentum: "Sector Heating Up",
  volume_anomaly: "Unusual Volume",
  liquidity_stress: "Heavy Trading, Thin Pool",
};

trackRecordRouter.get("/", async (_req, res) => {
  const db = getDb();

  const signalRows = await db
    .select({
      signal: schema.detectedSignals,
      slug: schema.investigations.slug,
    })
    .from(schema.detectedSignals)
    .innerJoin(
      schema.investigations,
      eq(schema.detectedSignals.id, schema.investigations.signalId),
    )
    .orderBy(desc(schema.detectedSignals.firstDetectedAt))
    .limit(100);

  const outcomeRows = await db
    .select()
    .from(schema.signalOutcomes)
    .orderBy(desc(schema.signalOutcomes.evaluatedAt));

  const outcomesBySignal = new Map<number, SignalOutcomeItem[]>();
  for (const o of outcomeRows) {
    const list = outcomesBySignal.get(o.signalId) ?? [];
    list.push({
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
    outcomesBySignal.set(o.signalId, list);
  }

  let totalGraded = 0;
  let confirmedCount = 0;
  let mixedCount = 0;
  let invalidatedCount = 0;
  const excess24h: number[] = [];
  const excess7d: number[] = [];

  const detectorStats = new Map<
    DetectorType,
    { graded: number; confirmed: number; excess24h: number[] }
  >();

  const items: TrackRecordResponse["items"] = [];

  for (const { signal, slug } of signalRows) {
    const outcomes = outcomesBySignal.get(signal.id) ?? [];
    const dt = signal.detectorType as DetectorType;

    // Pick primary outcome (24h preferred, else latest) for summary aggregation
    const primary =
      outcomes.find((o) => o.window === "24h") ?? outcomes[0] ?? null;

    if (primary) {
      totalGraded += 1;
      if (primary.verdict === "confirmed") confirmedCount += 1;
      else if (primary.verdict === "mixed") mixedCount += 1;
      else invalidatedCount += 1;

      const dStat = detectorStats.get(dt) ?? {
        graded: 0,
        confirmed: 0,
        excess24h: [],
      };
      dStat.graded += 1;
      if (primary.verdict === "confirmed") dStat.confirmed += 1;

      const o24 = outcomes.find((o) => o.window === "24h");
      if (o24?.excessReturnPct !== null && o24?.excessReturnPct !== undefined) {
        excess24h.push(o24.excessReturnPct);
        dStat.excess24h.push(o24.excessReturnPct);
      }
      const o7 = outcomes.find((o) => o.window === "7d");
      if (o7?.excessReturnPct !== null && o7?.excessReturnPct !== undefined) {
        excess7d.push(o7.excessReturnPct);
      }
      detectorStats.set(dt, dStat);
    }

    const feedItem: FeedSignalItem = {
      id: signal.id,
      slug,
      topic: signal.topic as TopicType,
      detectorType: dt,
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
      detectedAt: signal.firstDetectedAt.toISOString(),
      receiptMetrics: signal.receiptMetricsJson,
      sparkline7d: signal.sparkline7dJson,
      hypothesisText: signal.hypothesisText,
      benchmarkType: signal.benchmarkType as SignalBenchmarkType | null,
      compositeTags: signal.compositeTagsJson ?? [],
      latestOutcome: primary,
    };

    items.push({ signal: feedItem, outcomes });
  }

  const avg = (arr: number[]) =>
    arr.length > 0
      ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2))
      : null;

  const byDetector: TrackRecordResponse["byDetector"] = (
    Object.keys(DETECTOR_LABELS) as DetectorType[]
  ).map((dt) => {
    const stat = detectorStats.get(dt);
    const graded = stat?.graded ?? 0;
    const confirmed = stat?.confirmed ?? 0;
    return {
      detectorType: dt,
      plainLabel: DETECTOR_LABELS[dt],
      gradedCount: graded,
      confirmedCount: confirmed,
      hitRatePct:
        graded > 0 ? Number(((confirmed / graded) * 100).toFixed(1)) : null,
      avgExcessReturn24hPct: stat ? avg(stat.excess24h) : null,
    };
  });

  const payload: TrackRecordResponse = {
    summary: {
      totalSignals: signalRows.length,
      totalGraded,
      confirmedCount,
      mixedCount,
      invalidatedCount,
      hitRatePct:
        totalGraded > 0
          ? Number(((confirmedCount / totalGraded) * 100).toFixed(1))
          : null,
      avgExcessReturn24hPct: avg(excess24h),
      avgExcessReturn7dPct: avg(excess7d),
    },
    byDetector,
    items,
  };

  res.json(payload);
});
