import { Router } from "express";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import type {
  ConfidenceLevel,
  DetectorType,
  InvestigationDetail,
  QualityTag,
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
      detectedAt: row.signal.detectedAt.toISOString(),
      receiptMetrics: row.signal.receiptMetricsJson,
      sparkline7d: row.signal.sparkline7dJson,
    },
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
