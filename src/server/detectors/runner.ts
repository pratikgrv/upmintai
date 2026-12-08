import { and, desc, eq, notInArray } from "drizzle-orm";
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
  signalsUpdated: number;
  investigationsUpserted: number;
}

const ENRICHMENT_REFRESH_MS = 6 * 3600_000;

async function processCandidate(
  c: DetectedCandidate,
  coverageHours: number,
): Promise<{
  candidate: DetectedCandidate;
  slug: string;
  enrichment: Awaited<ReturnType<typeof fetchSignalEnrichment>>;
  explanation: Awaited<ReturnType<typeof generateInvestigationExplanation>>["explanation"];
  model: string;
  generatedAt: Date;
}> {
  const db = getDb();
  const slug = `${slugify(c.detectorType)}-${slugify(c.subjectId)}`;

  const [existing] = await db
    .select({
      enrichmentJson: schema.investigations.enrichmentJson,
      aiExplanationJson: schema.investigations.aiExplanationJson,
      aiModel: schema.investigations.aiModel,
      generatedAt: schema.investigations.generatedAt,
      signalStatus: schema.detectedSignals.status,
      severityScore: schema.detectedSignals.severityScore,
    })
    .from(schema.investigations)
    .innerJoin(
      schema.detectedSignals,
      eq(schema.investigations.signalId, schema.detectedSignals.id),
    )
    .where(eq(schema.investigations.slug, slug))
    .limit(1);

  const isFreshActive =
    existing &&
    existing.signalStatus === "active" &&
    Date.now() - existing.generatedAt.getTime() < ENRICHMENT_REFRESH_MS &&
    Math.abs(c.severityScore - existing.severityScore) < 10;

  if (isFreshActive) {
    return {
      candidate: c,
      slug,
      enrichment: existing.enrichmentJson,
      explanation: existing.aiExplanationJson,
      model: existing.aiModel,
      generatedAt: existing.generatedAt,
    };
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

  return { candidate: c, slug, enrichment, explanation, model, generatedAt: new Date() };
}

export async function runDetectorsAndInvestigations(): Promise<AnalyzeResult> {
  const db = getDb();
  const coverageHours = await getPoolSnapshotCoverageHours();

  const [volCandidates, catOut, liqCandidates] = await Promise.all([
    detectVolumeAnomalies(),
    detectCategoryMomentum(),
    detectLiquidityStress(),
  ]);

  const [solLatest] = await db
    .select({ priceUsd: schema.marketSnapshots.priceUsd })
    .from(schema.marketSnapshots)
    .where(eq(schema.marketSnapshots.assetId, "solana"))
    .orderBy(desc(schema.marketSnapshots.observedAt))
    .limit(1);
  const currentSolPrice = solLatest?.priceUsd ?? null;

  const allCandidates: DetectedCandidate[] = [
    ...catOut.candidates,
    ...volCandidates,
    ...liqCandidates,
  ].sort((a, b) => b.severityScore - a.severityScore);

  // Detect composite patterns across detectors (e.g., Volume Spike + Thin Pool on same mint/coin)
  const volMints = new Set(
    volCandidates
      .map((c) => c.enrichmentTarget.solanaMint)
      .filter((m): m is string => Boolean(m)),
  );
  const liqMints = new Set(
    liqCandidates
      .map((c) => c.enrichmentTarget.solanaMint)
      .filter((m): m is string => Boolean(m)),
  );
  const getCompositeTags = (c: DetectedCandidate): string[] => {
    const tags: string[] = [];
    const mint = c.enrichmentTarget.solanaMint;
    if (mint && volMints.has(mint) && liqMints.has(mint)) {
      tags.push("Volume Spike + Thin Pool");
    }
    if (c.detectorType === "category_momentum" && c.qualityTag === "broad_move") {
      tags.push("Broad Sector Rotation");
    }
    return tags;
  };

  // Process enrichment + AI explanations in bounded concurrent batches of 3
  const processed: Array<Awaited<ReturnType<typeof processCandidate>>> = [];
  for (let i = 0; i < allCandidates.length; i += 3) {
    const batch = allCandidates.slice(i, i + 3);
    const results = await Promise.all(
      batch.map((c) => processCandidate(c, coverageHours)),
    );
    processed.push(...results);
  }

  let signalsCreated = 0;
  let signalsUpdated = 0;
  let investigationsUpserted = 0;
  const activeSignalIds: number[] = [];
  const now = new Date();

  for (const item of processed) {
    const { candidate: c, slug, enrichment, explanation, model, generatedAt } = item;

    const [existingInv] = await db
      .select({
        id: schema.investigations.id,
        signalId: schema.investigations.signalId,
      })
      .from(schema.investigations)
      .where(eq(schema.investigations.slug, slug))
      .limit(1);

    const compositeTags = getCompositeTags(c);
    const entryMetrics = {
      ...c.entryMetrics,
      entrySolPriceUsd: c.entryMetrics.entrySolPriceUsd ?? currentSolPrice,
    };

    let signalId: number;

    if (existingInv) {
      signalId = existingInv.signalId;
      const [existingSig] = await db
        .select({
          status: schema.detectedSignals.status,
          entryMetricsJson: schema.detectedSignals.entryMetricsJson,
        })
        .from(schema.detectedSignals)
        .where(eq(schema.detectedSignals.id, signalId))
        .limit(1);

      const isReactivating = existingSig?.status === "resolved";
      if (isReactivating) {
        await db
          .delete(schema.signalOutcomes)
          .where(eq(schema.signalOutcomes.signalId, signalId));
      }
      await db
        .update(schema.detectedSignals)
        .set({
          plainLabel: c.plainLabel,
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
          hypothesisText: c.hypothesisText,
          benchmarkType: c.benchmarkType,
          compositeTagsJson: compositeTags,
          ...(isReactivating || !existingSig?.entryMetricsJson
            ? { entryMetricsJson: entryMetrics, firstDetectedAt: now }
            : {}),
          detectedAt: now,
          status: "active",
        })
        .where(eq(schema.detectedSignals.id, signalId));

      await db
        .delete(schema.signalEvidence)
        .where(eq(schema.signalEvidence.signalId, signalId));

      if (c.evidence.length > 0) {
        await db.insert(schema.signalEvidence).values(
          c.evidence.map((e) => ({
            signalId,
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

      await db
        .update(schema.investigations)
        .set({
          headline: c.title,
          contributorsJson: c.contributors,
          historicalSeriesJson: c.historicalSeries,
          enrichmentJson: enrichment,
          methodologyJson: c.methodology,
          aiExplanationJson: explanation,
          solanaAddress: c.solanaAddressToVerify?.address ?? null,
          solanaAddressKind: c.solanaAddressToVerify?.kind ?? null,
          aiModel: model,
          generatedAt,
        })
        .where(eq(schema.investigations.id, existingInv.id));

      signalsUpdated += 1;
      investigationsUpserted += 1;
    } else {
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
          hypothesisText: c.hypothesisText,
          benchmarkType: c.benchmarkType,
          compositeTagsJson: compositeTags,
          entryMetricsJson: entryMetrics,
          firstDetectedAt: now,
          status: "active",
        })
        .returning({ id: schema.detectedSignals.id });

      signalId = insertedSignal.id;

      if (c.evidence.length > 0) {
        await db.insert(schema.signalEvidence).values(
          c.evidence.map((e) => ({
            signalId,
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

      await db.insert(schema.investigations).values({
        signalId,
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

      signalsCreated += 1;
      investigationsUpserted += 1;
    }

    activeSignalIds.push(signalId);
  }

  // Resolve any previously active signals that did not trigger in this run
  if (activeSignalIds.length > 0) {
    await db
      .update(schema.detectedSignals)
      .set({ status: "resolved" })
      .where(
        and(
          eq(schema.detectedSignals.status, "active"),
          notInArray(schema.detectedSignals.id, activeSignalIds),
        ),
      );
  } else {
    await db
      .update(schema.detectedSignals)
      .set({ status: "resolved" })
      .where(eq(schema.detectedSignals.status, "active"));
  }

  return { signalsCreated, signalsUpdated, investigationsUpserted };
}
