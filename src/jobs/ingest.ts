import "dotenv/config";
import { eq } from "drizzle-orm";
import { closeDb, getDb, schema } from "../server/db/index.js";
import { ingestSolanaAssets } from "../server/ingestion/assets.js";
import { backfillSolanaHistory } from "../server/ingestion/history.js";
import { ingestMacroRegime } from "../server/ingestion/macro.js";
import { ingestSolanaPools } from "../server/ingestion/pools.js";

async function main() {
  const withBackfill = process.argv.includes("--backfill");
  const db = getDb();

  const [run] = await db
    .insert(schema.ingestionRuns)
    .values({
      jobName: withBackfill ? "ingest_with_backfill" : "ingest_snapshot",
      status: "running",
    })
    .returning({ id: schema.ingestionRuns.id });

  try {
    console.log("[ingest] Fetching L1/L2 global & Solana macro regime...");
    const macroRes = await ingestMacroRegime();
    console.log(
      `[ingest] Macro state: ${macroRes.globalStateLabel} | Solana: ${macroRes.solanaStateLabel}`,
    );

    console.log("[ingest] Fetching Solana assets & categories...");
    const assetRes = await ingestSolanaAssets();
    console.log(
      `[ingest] Assets upserted: ${assetRes.assetsUpserted}, snapshots: ${assetRes.snapshotsWritten}`,
    );

    let backfillRes = { assetsBackfilled: 0, dailyRowsInserted: 0, apiCalls: 0 };
    if (withBackfill) {
      console.log("[ingest] Backfilling 35-day market_chart history...");
      backfillRes = await backfillSolanaHistory(60);
      console.log(
        `[ingest] Backfilled ${backfillRes.assetsBackfilled} assets (${backfillRes.dailyRowsInserted} daily rows)`,
      );
    }

    console.log("[ingest] Fetching Solana DEX pools...");
    const poolRes = await ingestSolanaPools();
    console.log(
      `[ingest] Pools upserted: ${poolRes.poolsUpserted}, snapshots: ${poolRes.snapshotsWritten}`,
    );

    const totalRecords =
      (macroRes.written ? 1 : 0) +
      assetRes.snapshotsWritten +
      backfillRes.dailyRowsInserted +
      poolRes.snapshotsWritten;
    const totalCalls =
      macroRes.apiCalls +
      assetRes.apiCalls +
      backfillRes.apiCalls +
      poolRes.apiCalls;

    await db
      .update(schema.ingestionRuns)
      .set({
        status: "completed",
        recordsWritten: totalRecords,
        apiCallsEstimated: totalCalls,
        finishedAt: new Date(),
      })
      .where(eq(schema.ingestionRuns.id, run.id));

    console.log(
      `[ingest] Done. Records written: ${totalRecords}, est. API calls: ${totalCalls}`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await db
      .update(schema.ingestionRuns)
      .set({
        status: "failed",
        errorMessage: msg,
        finishedAt: new Date(),
      })
      .where(eq(schema.ingestionRuns.id, run.id));
    console.error("[ingest] Failed:", msg);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

main();
