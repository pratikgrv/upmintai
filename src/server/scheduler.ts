import { ingestSolanaAssets } from "./ingestion/assets.js";
import { ingestMacroRegime } from "./ingestion/macro.js";
import { ingestSolanaPools } from "./ingestion/pools.js";
import { runDetectorsAndInvestigations } from "./detectors/runner.js";
import { evaluateSignalOutcomes } from "./detectors/outcomeEvaluator.js";
import { generateAndSaveDailyReport } from "./reports/dailyReport.js";

let isPipelineRunning = false;
let lastReportDate = "";

async function runCycle() {
  if (isPipelineRunning) {
    console.log("[scheduler] Previous cycle still running, skipping.");
    return;
  }

  isPipelineRunning = true;
  try {
    console.log("[scheduler] Starting scheduled ingest + analyze cycle...");
    const macro = await ingestMacroRegime();
    const assets = await ingestSolanaAssets();
    const pools = await ingestSolanaPools();
    const analysis = await runDetectorsAndInvestigations();
    const outcomes = await evaluateSignalOutcomes();
    console.log(
      `[scheduler] Cycle done (${macro.solanaStateLabel}): ${assets.snapshotsWritten} asset snaps, ${pools.snapshotsWritten} pool snaps, ${analysis.investigationsUpserted} active signals, ${outcomes.outcomesRecorded} outcomes graded.`,
    );

    const today = new Date().toISOString().slice(0, 10);
    if (lastReportDate !== today) {
      await generateAndSaveDailyReport(today);
      lastReportDate = today;
      console.log(`[scheduler] Daily report updated for ${today}.`);
    }
  } catch (err) {
    console.error("[scheduler] Cycle failed:", err);
  } finally {
    isPipelineRunning = false;
  }
}

export function startScheduler(intervalMinutes = 30): void {
  const safeMinutes = Math.max(10, intervalMinutes);
  console.log(
    `[scheduler] In-process scheduler enabled (every ${safeMinutes}m).`,
  );

  // Run first cycle 15s after server boot so health checks pass immediately
  setTimeout(() => {
    void runCycle();
  }, 15_000);

  setInterval(() => {
    void runCycle();
  }, safeMinutes * 60_000);
}
