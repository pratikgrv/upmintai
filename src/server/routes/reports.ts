import { Router } from "express";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import type {
  ConfidenceLevel,
  DetectorType,
  FeedSignalItem,
  OutcomeVerdict,
  OutcomeWindow,
  QualityTag,
  ReportDetail,
  SubjectType,
  TopicType,
} from "../../shared/types.js";

export const reportsRouter = Router();

async function loadReport(reportRow: typeof schema.reports.$inferSelect): Promise<ReportDetail> {
  const db = getDb();
  const sections = await db
    .select()
    .from(schema.reportSections)
    .where(eq(schema.reportSections.reportId, reportRow.id))
    .orderBy(schema.reportSections.sortOrder);

  const signalIds = Array.from(
    new Set(sections.flatMap((s) => s.linkedSignalIdsJson)),
  );

  let linkedSignals: FeedSignalItem[] = [];
  if (signalIds.length > 0) {
    const rows = await db
      .select({
        signal: schema.detectedSignals,
        slug: schema.investigations.slug,
      })
      .from(schema.detectedSignals)
      .innerJoin(
        schema.investigations,
        eq(schema.detectedSignals.id, schema.investigations.signalId),
      )
      .where(inArray(schema.detectedSignals.id, signalIds));

    linkedSignals = rows.map(({ signal, slug }) => ({
      id: signal.id,
      slug,
      topic: signal.topic as TopicType,
      detectorType: signal.detectorType as DetectorType,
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
      detectedAt: signal.detectedAt.toISOString(),
      receiptMetrics: signal.receiptMetricsJson,
      sparkline7d: signal.sparkline7dJson,
    }));
  }

  // Recent graded outcomes for Track Record Check-In
  const recentOutcomeRows = await db
    .select({
      outcome: schema.signalOutcomes,
      signal: schema.detectedSignals,
      slug: schema.investigations.slug,
    })
    .from(schema.signalOutcomes)
    .innerJoin(
      schema.detectedSignals,
      eq(schema.signalOutcomes.signalId, schema.detectedSignals.id),
    )
    .innerJoin(
      schema.investigations,
      eq(schema.detectedSignals.id, schema.investigations.signalId),
    )
    .orderBy(desc(schema.signalOutcomes.evaluatedAt))
    .limit(12);

  let confirmedCount = 0;
  let mixedCount = 0;
  let invalidatedCount = 0;
  for (const r of recentOutcomeRows) {
    if (r.outcome.verdict === "confirmed") confirmedCount += 1;
    else if (r.outcome.verdict === "mixed") mixedCount += 1;
    else invalidatedCount += 1;
  }

  return {
    reportDate: reportRow.reportDate,
    headline: reportRow.headline,
    overallMetrics: reportRow.overallMetricsJson,
    macroBackdrop: reportRow.macroBackdropJson,
    categories: reportRow.categorySummaryJson,
    sections: sections.map((s) => ({
      sectionType: s.sectionType as
        | "observed_data"
        | "analytical_interpretation"
        | "open_questions",
      title: s.title,
      bodyMarkdown: s.bodyMarkdown,
      linkedSignalIds: s.linkedSignalIdsJson,
    })),
    linkedSignals,
    trackRecordCheckIn: {
      totalGraded: recentOutcomeRows.length,
      confirmedCount,
      mixedCount,
      invalidatedCount,
      recentOutcomes: recentOutcomeRows.slice(0, 6).map((r) => ({
        slug: r.slug,
        title: r.signal.title,
        plainLabel: r.signal.plainLabel,
        window: r.outcome.window as OutcomeWindow,
        verdict: r.outcome.verdict as OutcomeVerdict,
        excessReturnPct: r.outcome.excessReturnPct,
        liquidityRetentionPct: r.outcome.liquidityRetentionPct,
      })),
    },
    generatedAt: reportRow.generatedAt.toISOString(),
  };
}

reportsRouter.get("/latest", async (_req, res) => {
  const db = getDb();
  const [latest] = await db
    .select()
    .from(schema.reports)
    .orderBy(desc(schema.reports.reportDate))
    .limit(1);

  if (!latest) {
    res.status(404).json({ error: "No daily report generated yet" });
    return;
  }

  res.json(await loadReport(latest));
});

reportsRouter.get("/:date", async (req, res) => {
  const { date } = req.params;
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.reports)
    .where(eq(schema.reports.reportDate, date))
    .limit(1);

  if (!row) {
    res.status(404).json({ error: `No report found for ${date}` });
    return;
  }

  res.json(await loadReport(row));
});
