import { Router } from "express";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import type {
  ConfidenceLevel,
  DetectorType,
  InvestigationDetail,
  OutcomeVerdict,
  OutcomeWindow,
  QualityTag,
  SignalBenchmarkType,
  SubjectType,
  TopicType,
} from "../../shared/types.js";

export const investigationsRouter = Router();

investigationsRouter.get("/:slug", async (req, res) => {
  const { slug } = req.params;
  const db = getDb();

  const [row] = await db
    .select({
      investigation: schema.investigations,
      signal: schema.detectedSignals,
    })
    .from(schema.investigations)
    .innerJoin(
      schema.detectedSignals,
      eq(schema.investigations.signalId, schema.detectedSignals.id),
    )
    .where(eq(schema.investigations.slug, slug))
    .limit(1);

  if (!row) {
    res.status(404).json({ error: "Investigation not found" });
    return;
  }

  const evidenceRows = await db
    .select()
    .from(schema.signalEvidence)
    .where(eq(schema.signalEvidence.signalId, row.signal.id));

  const outcomeRows = await db
    .select()
    .from(schema.signalOutcomes)
    .where(eq(schema.signalOutcomes.signalId, row.signal.id))
    .orderBy(asc(schema.signalOutcomes.evaluatedAt));

  const detail: InvestigationDetail = {
    signal: {
      id: row.signal.id,
      slug: row.investigation.slug,
      topic: row.signal.topic as TopicType,
      detectorType: row.signal.detectorType as DetectorType,
      plainLabel: row.signal.plainLabel,
      subjectType: row.signal.subjectType as SubjectType,
      subjectId: row.signal.subjectId,
      title: row.signal.title,
      summary: row.signal.summaryRaw,
      qualityTag: row.signal.qualityTag as QualityTag,
      plainQualityTag: row.signal.plainQualityTag,
      severityScore: row.signal.severityScore,
      confidence: row.signal.confidence as ConfidenceLevel,
      detectionWindow: row.signal.detectionWindow,
      baselineWindow: row.signal.baselineWindow,
      detectedAt: row.signal.firstDetectedAt.toISOString(),
      receiptMetrics: row.signal.receiptMetricsJson,
      sparkline7d: row.signal.sparkline7dJson,
      hypothesisText: row.signal.hypothesisText,
      benchmarkType: row.signal.benchmarkType as SignalBenchmarkType | null,
      compositeTags: row.signal.compositeTagsJson ?? [],
    },
    hypothesisText: row.signal.hypothesisText,
    benchmarkType: row.signal.benchmarkType as SignalBenchmarkType | null,
    compositeTags: row.signal.compositeTagsJson ?? [],
    entryMetrics: row.signal.entryMetricsJson ?? null,
    outcomes: outcomeRows.map((o) => ({
      window: o.window as OutcomeWindow,
      evaluatedAt: o.evaluatedAt.toISOString(),
      assetReturnPct: o.assetReturnPct,
      benchmarkReturnPct: o.benchmarkReturnPct,
      excessReturnPct: o.excessReturnPct,
      volumePersistenceRatio: o.volumePersistenceRatio,
      liquidityRetentionPct: o.liquidityRetentionPct,
      verdict: o.verdict as OutcomeVerdict,
      notes: o.notes,
    })),
    evidence: evidenceRows.map((e) => ({
      metricName: e.metricName,
      observedValue: e.observedValue,
      baselineValue: e.baselineValue,
      deltaPct: e.deltaPct,
      zScore: e.zScore,
      sampleSize: e.sampleSize,
      notes: e.notes,
    })),
    contributors: row.investigation.contributorsJson,
    historicalSeries: row.investigation.historicalSeriesJson,
    enrichment: row.investigation.enrichmentJson,
    methodology: row.investigation.methodologyJson,
    aiExplanation: row.investigation.aiExplanationJson,
    solanaAddressToVerify:
      row.investigation.solanaAddress && row.investigation.solanaAddressKind
        ? {
            address: row.investigation.solanaAddress,
            kind: row.investigation.solanaAddressKind as "mint" | "pool",
          }
        : null,
    generatedAt: row.investigation.generatedAt.toISOString(),
  };

  res.json(detail);
});
