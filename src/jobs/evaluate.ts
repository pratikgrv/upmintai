import "dotenv/config";
import { closeDb } from "../server/db/index.js";
import { evaluateSignalOutcomes } from "../server/detectors/outcomeEvaluator.js";

async function main() {
  try {
    console.log("[evaluate] Checking elapsed signal checkpoints...");
    const res = await evaluateSignalOutcomes();
    console.log(
      `[evaluate] Complete. Signals checked: ${res.signalsChecked}, outcomes recorded: ${res.outcomesRecorded}`,
    );
  } catch (err) {
    console.error("[evaluate] Failed:", err);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

main();
