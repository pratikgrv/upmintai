import test from "node:test";
import assert from "node:assert/strict";
import {
  computeHhi,
  formatUsd,
  mean,
  slugify,
  stdDev,
  zScore,
} from "./stats.js";
import { classifyMacroAndSolanaState } from "./macroState.js";
import { gradeOutcome } from "./outcomeEvaluator.js";

test("mean handles empty and populated arrays", () => {
  assert.equal(mean([]), 0);
  assert.equal(mean([10, 20, 30]), 20);
});

test("stdDev returns 0 for < 2 elements and exact population std dev", () => {
  assert.equal(stdDev([]), 0);
  assert.equal(stdDev([5]), 0);
  assert.equal(stdDev([10, 20]), 5);
});

test("zScore applies 15% volatility floor on flat series", () => {
  // Flat baseline of 100 -> stdDev is 0, floor is max(0, 15, 1) = 15
  const z = zScore(130, [100, 100, 100, 100, 100]);
  assert.equal(z, 2);
});

test("zScore returns 0 when baseline has fewer than 2 points", () => {
  assert.equal(zScore(500, [100]), 0);
});

test("computeHhi detects concentration vs equal spread", () => {
  const equal = computeHhi([100, 100, 100, 100]);
  assert.ok(Math.abs(equal - 0.25) < 1e-9);

  const monopoly = computeHhi([900, 50, 50]);
  assert.ok(monopoly > 0.8);

  assert.equal(computeHhi([0, 0]), 0);
});

test("formatUsd formats billions, millions, thousands, and small USD", () => {
  assert.equal(formatUsd(2_500_000_000), "$2.50B");
  assert.equal(formatUsd(3_400_000), "$3.4M");
  assert.equal(formatUsd(42_600), "$43K");
  assert.equal(formatUsd(250), "$250");
});

test("slugify produces deterministic URL-safe slugs", () => {
  assert.equal(
    slugify("liquidity_stress-So11111111"),
    "liquidity-stress-so11111111",
  );
});

test("classifyMacroAndSolanaState detects risk-on altcoins and Solana outperformance", () => {
  const res = classifyMacroAndSolanaState({
    totalMcapChange24hPct: 3.4,
    btcDominancePct: 54.2,
    ethDominancePct: 12.1,
    solDominancePct: 4.5,
    btcChange24hPct: 1.5,
    ethChange24hPct: 2.0,
    solChange24hPct: 5.8,
  });
  assert.equal(res.globalStateLabel, "Risk-On: Altcoins Expanding");
  assert.equal(res.solanaStateLabel, "Solana Outperforming Majors");
  assert.equal(res.solVsBtc24hPct, 4.3);
  assert.equal(res.solVsEth24hPct, 3.8);
});

test("gradeOutcome evaluates liquidity_stress, category_momentum, and volume_anomaly", () => {
  assert.equal(
    gradeOutcome({
      detectorType: "liquidity_stress",
      excessReturnPct: null,
      volumePersistenceRatio: 0.9,
      liquidityRetentionPct: 104,
    }).verdict,
    "confirmed",
  );
  assert.equal(
    gradeOutcome({
      detectorType: "liquidity_stress",
      excessReturnPct: null,
      volumePersistenceRatio: 0.5,
      liquidityRetentionPct: 70,
    }).verdict,
    "invalidated",
  );
  assert.equal(
    gradeOutcome({
      detectorType: "volume_anomaly",
      excessReturnPct: 4.5,
      volumePersistenceRatio: 1.1,
      liquidityRetentionPct: null,
    }).verdict,
    "confirmed",
  );
  assert.equal(
    gradeOutcome({
      detectorType: "category_momentum",
      excessReturnPct: null,
      volumePersistenceRatio: 0.4,
      liquidityRetentionPct: null,
    }).verdict,
    "invalidated",
  );
});
