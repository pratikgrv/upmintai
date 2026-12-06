import "dotenv/config";
import { closeDb } from "../server/db/index.js";
import { runDetectorsAndInvestigations } from "../server/detectors/runner.js";

async function main() {
  try {
    console.log("[analyze] Running deterministic Solana detectors...");
    const res = await runDetectorsAndInvestigations();
    console.log(
      `[analyze] Complete. Signals created: ${res.signalsCreated}, investigations: ${res.investigationsCreated}`,
    );
  } catch (err) {
    console.error("[analyze] Failed:", err);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

main();
