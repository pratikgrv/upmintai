import { eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import { generateInvestigationExplanation } from "../clients/aiExplainer.js";
import { fetchSignalEnrichment } from "../ingestion/enrichment.js";
import { getPoolSnapshotCoverageHours } from "../ingestion/pools.js";
import { detectCategoryMomentum } from "./categoryMomentum.js";
import { detectLiquidityStress } from "./liquidityStress.js";
import { slugify } from "./stats.js";
import {
  detectVolumeAnomalies,
  type DetectedCandidate,
} from "./volumeAnomaly.js";

export interface AnalyzeResult {
  signalsCreated: number;
  investigationsCreated: number;
}

export async function runDetectorsAndInvestigations(): Promise<AnalyzeResult> {
  const db = getDb();
  const coverageHours = await getPoolSnapshotCoverageHours();

  const [volCandidates, catOut, liqCandidates] = await Promise.all([
    detectVolumeAnomalies(),
    detectCategoryMomentum(),
    detectLiquidityStress(),
  ]);

  const allCandidates: DetectedCandidate[] = [
    ...catOut.candidates,
    ...volCandidates,
    ...liqCandidates,
  ].sort((a, b) => b.severityScore - a.severityScore);

  // Mark previous active signals as resolved so feed reflects latest analysis run
  await db
    .update(schema.detectedSignals)
    .set({ status: "resolved" })
    .where(eq(schema.detectedSignals.status, "active"));

  let signalsCreated = 0;
  let investigationsCreated = 0;
  const runStamp = Date.now().toString(36);

  for (const c of allCandidates) {
    const [insertedSignal] = await db
      .insert(schema.detectedSignals)
      .values({
        topic: "market_movements",
        detectorType: c.detectorType,
        plainLabel: c.plainLabel,
        subjectType: c.subjectType,
        subjectId: c.subjectId,
        title: c.title,
        summaryRaw: c.summaryRaw,
        qualityTag: c.qualityTag,
        plainQualityTag: c.plainQualityTag,
        severityScore: c.severityScore,
        confidence: c.confidence,
        detectionWindow: c.detectionWindow,
        baselineWindow: c.baselineWindow,
        receiptMetricsJson: c.receiptMetrics,
        sparkline7dJson: c.sparkline7d,
        status: "active",
      })
      .returning({ id: schema.detectedSignals.id });

    signalsCreated += 1;

    if (c.evidence.length > 0) {
      await db.insert(schema.signalEvidence).values(
        c.evidence.map((e) => ({
          signalId: insertedSignal.id,
          metricName: e.metricName,
          observedValue: e.observedValue,
          baselineValue: e.baselineValue,
          deltaPct: e.deltaPct,
          zScore: e.zScore,
          sampleSize: e.sampleSize,
          notes: e.notes,
        })),
      );
    }

    const enrichment = await fetchSignalEnrichment({
      ...c.enrichmentTarget,
      snapshotHoursCollected: coverageHours,
    });

    const { explanation, model } = await generateInvestigationExplanation({
      title: c.title,
      plainLabel: c.plainLabel,
      plainQualityTag: c.plainQualityTag,
      evidence: c.evidence,
      topContributors: c.contributors,
      limitations: c.methodology.limitations,
    });

    const slug = `${slugify(c.detectorType)}-${slugify(c.subjectId)}-${runStamp}-${insertedSignal.id}`;

    await db.insert(schema.investigations).values({
      signalId: insertedSignal.id,
      slug,
      headline: c.title,
      contributorsJson: c.contributors,
      historicalSeriesJson: c.historicalSeries,
      enrichmentJson: enrichment,
      methodologyJson: c.methodology,
      aiExplanationJson: explanation,
      solanaAddress: c.solanaAddressToVerify?.address ?? null,
      solanaAddressKind: c.solanaAddressToVerify?.kind ?? null,
      aiModel: model,
    });

    investigationsCreated += 1;
  }

  return { signalsCreated, investigationsCreated };
}
