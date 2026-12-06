import "dotenv/config";
import { closeDb } from "../server/db/index.js";
import { generateAndSaveDailyReport } from "../server/reports/dailyReport.js";

async function main() {
  try {
    console.log("[report] Generating Daily Solana Intelligence Brief...");
    const res = await generateAndSaveDailyReport();
    console.log(`[report] Saved report #${res.reportId} for ${res.reportDate}`);
  } catch (err) {
    console.error("[report] Failed:", err);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

main();
