import { desc } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import type { MarketRegimeSummary } from "../../shared/types.js";

export interface MacroClassificationInput {
  totalMcapChange24hPct: number | null;
  btcDominancePct: number | null;
  ethDominancePct: number | null;
  solDominancePct: number | null;
  btcChange24hPct: number | null;
  ethChange24hPct: number | null;
  solChange24hPct: number | null;
}

export interface MacroClassificationOutput {
  globalStateLabel: string;
  globalStateSummary: string;
  solanaStateLabel: string;
  solanaStateSummary: string;
  solVsBtc24hPct: number | null;
  solVsEth24hPct: number | null;
}

function fmtSignedPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "0.0%";
  const sign = v >= 0 ? "+" : "";
  return `${sign}${v.toFixed(1)}%`;
}

export function classifyMacroAndSolanaState(
  input: MacroClassificationInput,
): MacroClassificationOutput {
  const mcapChg = input.totalMcapChange24hPct;
  const btcChg = input.btcChange24hPct;
  const ethChg = input.ethChange24hPct;
  const solChg = input.solChange24hPct;
  const btcDom = input.btcDominancePct;

  const solVsBtc =
    solChg !== null && btcChg !== null ? solChg - btcChg : null;
  const solVsEth =
    solChg !== null && ethChg !== null ? solChg - ethChg : null;

  // 1. Global Market State (L1)
  let globalStateLabel = "Range-Bound Market";
  let globalStateSummary =
    "Total crypto market cap is little changed over the last 24h.";

  if (mcapChg !== null) {
    if (mcapChg >= 2.0) {
      if (btcChg !== null && mcapChg - btcChg >= 0.8) {
        globalStateLabel = "Risk-On: Altcoins Expanding";
        globalStateSummary = `Total crypto market cap rose ${fmtSignedPct(mcapChg)} while outpacing BTC (${fmtSignedPct(btcChg)}), signaling broader risk appetite.`;
      } else {
        globalStateLabel = "BTC-Led Market Rally";
        globalStateSummary = `Total market cap gained ${fmtSignedPct(mcapChg)} with Bitcoin (${fmtSignedPct(btcChg)}) setting the pace (${btcDom !== null ? `${btcDom.toFixed(1)}% BTC dominance` : "BTC-led"}).`;
      }
    } else if (mcapChg <= -2.0) {
      if (btcChg !== null && btcChg > mcapChg + 0.5) {
        globalStateLabel = "Risk-Off: Capital Sheltering in BTC";
        globalStateSummary = `Total market cap fell ${fmtSignedPct(mcapChg)} while BTC (${fmtSignedPct(btcChg)}) held up better than the wider altcoin market.`;
      } else {
        globalStateLabel = "Broad Market Pullback";
        globalStateSummary = `Total crypto market cap declined ${fmtSignedPct(mcapChg)} across majors and altcoins over the last 24h.`;
      }
    } else {
      globalStateLabel = "Sideways Consolidation";
      globalStateSummary = `Total market cap moved ${fmtSignedPct(mcapChg)} in 24h (${btcDom !== null ? `BTC dominance at ${btcDom.toFixed(1)}%` : "mixed leadership"}).`;
    }
  }

  // 2. Solana vs. Rest of Crypto (L2)
  let solanaStateLabel = "Tracking Majors";
  let solanaStateSummary =
    "SOL is moving roughly in line with BTC and ETH over the last 24h.";

  if (solVsBtc !== null && solVsEth !== null && solChg !== null) {
    if (solVsBtc >= 2.0 && solVsEth >= 1.5) {
      solanaStateLabel = "Solana Outperforming Majors";
      solanaStateSummary = `SOL (${fmtSignedPct(solChg)}) is beating BTC by ${fmtSignedPct(solVsBtc)} and ETH by ${fmtSignedPct(solVsEth)} over 24h.`;
    } else if (solVsBtc <= -2.0 && solVsEth <= -1.5) {
      solanaStateLabel = "Solana Lagging Majors";
      solanaStateSummary = `SOL (${fmtSignedPct(solChg)}) trails BTC by ${fmtSignedPct(solVsBtc)} and ETH by ${fmtSignedPct(solVsEth)} over 24h.`;
    } else if (solVsBtc >= 1.5) {
      solanaStateLabel = "SOL Leading BTC";
      solanaStateSummary = `SOL (${fmtSignedPct(solChg)}) is ahead of BTC (${fmtSignedPct(btcChg)}) by ${fmtSignedPct(solVsBtc)} in 24h.`;
    } else if (solVsBtc <= -1.5) {
      solanaStateLabel = "SOL Trailing BTC";
      solanaStateSummary = `SOL (${fmtSignedPct(solChg)}) is lagging BTC (${fmtSignedPct(btcChg)}) by ${fmtSignedPct(solVsBtc)} in 24h.`;
    } else {
      solanaStateLabel = "In Line with Majors";
      solanaStateSummary = `SOL (${fmtSignedPct(solChg)}) is pacing closely with BTC (${fmtSignedPct(btcChg)}) and ETH (${fmtSignedPct(ethChg)}).`;
    }
  }

  return {
    globalStateLabel,
    globalStateSummary,
    solanaStateLabel,
    solanaStateSummary,
    solVsBtc24hPct: solVsBtc !== null ? Number(solVsBtc.toFixed(2)) : null,
    solVsEth24hPct: solVsEth !== null ? Number(solVsEth.toFixed(2)) : null,
  };
}

export async function getLatestMarketRegime(): Promise<MarketRegimeSummary | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.marketRegimes)
    .orderBy(desc(schema.marketRegimes.observedAt))
    .limit(1);

  if (!row) return null;

  return {
    observedAt: row.observedAt.toISOString(),
    totalMcapUsd: row.totalMcapUsd,
    totalMcapChange24hPct: row.totalMcapChange24hPct,
    totalVolume24hUsd: row.totalVolume24hUsd,
    btcDominancePct: row.btcDominancePct,
    ethDominancePct: row.ethDominancePct,
    solDominancePct: row.solDominancePct,
    btcPriceUsd: row.btcPriceUsd,
    btcChange24hPct: row.btcChange24hPct,
    ethPriceUsd: row.ethPriceUsd,
    ethChange24hPct: row.ethChange24hPct,
    solChange24hPct: row.solChange24hPct,
    solVsBtc24hPct: row.solVsBtc24hPct,
    solVsEth24hPct: row.solVsEth24hPct,
    globalStateLabel: row.globalStateLabel,
    globalStateSummary: row.globalStateSummary,
    solanaStateLabel: row.solanaStateLabel,
    solanaStateSummary: row.solanaStateSummary,
    solVsBenchmarksSeries: row.seriesJson ?? undefined,
  };
}
