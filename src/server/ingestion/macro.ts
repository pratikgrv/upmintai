import { getDb, schema } from "../db/index.js";
import { getCoinGeckoClient, paceRequest } from "../clients/coingecko.js";
import { classifyMacroAndSolanaState } from "../detectors/macroState.js";
import type { MarketRegimeSummary } from "../../shared/types.js";

export interface IngestMacroResult {
  written: boolean;
  apiCalls: number;
  globalStateLabel: string;
  solanaStateLabel: string;
}

interface MarketCoinWithSparkline {
  id?: string;
  current_price?: number;
  market_cap?: number;
  price_change_percentage_24h?: number;
  sparkline_in_7d?: { price?: number[] };
}

function buildNormalized7dSeries(
  solPrices: number[] | undefined,
  btcPrices: number[] | undefined,
  ethPrices: number[] | undefined,
): MarketRegimeSummary["solVsBenchmarksSeries"] | null {
  if (!solPrices || !btcPrices || !ethPrices) return null;
  const minLen = Math.min(solPrices.length, btcPrices.length, ethPrices.length);
  if (minLen < 12) return null;

  // Downsample ~168 hourly points to ~14 checkpoints (every ~12h) for a clean chart
  const step = Math.max(1, Math.floor(minLen / 14));
  const indices: number[] = [];
  for (let i = 0; i < minLen; i += step) {
    indices.push(i);
  }
  if (indices[indices.length - 1] !== minLen - 1) {
    indices.push(minLen - 1);
  }

  const solBase = solPrices[indices[0]];
  const btcBase = btcPrices[indices[0]];
  const ethBase = ethPrices[indices[0]];
  if (!solBase || !btcBase || !ethBase) return null;

  const nowMs = Date.now();
  const dates: string[] = [];
  const solPct: number[] = [];
  const btcPct: number[] = [];
  const ethPct: number[] = [];

  for (const idx of indices) {
    const hoursAgo = minLen - 1 - idx;
    const d = new Date(nowMs - hoursAgo * 3600_000);
    dates.push(
      d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
    );
    solPct.push(Number((((solPrices[idx] - solBase) / solBase) * 100).toFixed(2)));
    btcPct.push(Number((((btcPrices[idx] - btcBase) / btcBase) * 100).toFixed(2)));
    ethPct.push(Number((((ethPrices[idx] - ethBase) / ethBase) * 100).toFixed(2)));
  }

  return { dates, solPct, btcPct, ethPct };
}

export async function ingestMacroRegime(): Promise<IngestMacroResult> {
  const cg = getCoinGeckoClient();
  const db = getDb();
  let apiCalls = 0;

  const globalRes = await cg.global.get();
  apiCalls += 1;
  await paceRequest();

  const majors = (await cg.coins.markets.get({
    vs_currency: "usd",
    ids: "bitcoin,ethereum,solana",
    price_change_percentage: "24h",
    sparkline: true,
  })) as unknown as MarketCoinWithSparkline[];
  apiCalls += 1;
  await paceRequest();

  const g = globalRes.data as unknown as {
    total_market_cap?: { usd?: number };
    total_volume?: { usd?: number };
    market_cap_percentage?: { btc?: number; eth?: number; sol?: number };
    market_cap_change_percentage_24h_usd?: number;
  };

  const btc = majors.find((c) => c.id === "bitcoin");
  const eth = majors.find((c) => c.id === "ethereum");
  const sol = majors.find((c) => c.id === "solana");

  const totalMcapUsd = g?.total_market_cap?.usd ?? null;
  const totalVolume24hUsd = g?.total_volume?.usd ?? null;
  const totalMcapChange24hPct = g?.market_cap_change_percentage_24h_usd ?? null;
  const btcDominancePct = g?.market_cap_percentage?.btc ?? null;
  const ethDominancePct = g?.market_cap_percentage?.eth ?? null;
  const solDominancePct =
    g?.market_cap_percentage?.sol ??
    (totalMcapUsd && totalMcapUsd > 0 && sol?.market_cap
      ? Number(((sol.market_cap / totalMcapUsd) * 100).toFixed(2))
      : null);

  const classification = classifyMacroAndSolanaState({
    totalMcapChange24hPct,
    btcDominancePct,
    ethDominancePct,
    solDominancePct,
    btcChange24hPct: btc?.price_change_percentage_24h ?? null,
    ethChange24hPct: eth?.price_change_percentage_24h ?? null,
    solChange24hPct: sol?.price_change_percentage_24h ?? null,
  });

  const series = buildNormalized7dSeries(
    sol?.sparkline_in_7d?.price,
    btc?.sparkline_in_7d?.price,
    eth?.sparkline_in_7d?.price,
  );

  await db.insert(schema.marketRegimes).values({
    totalMcapUsd,
    totalMcapChange24hPct,
    totalVolume24hUsd,
    btcDominancePct,
    ethDominancePct,
    solDominancePct,
    btcPriceUsd: btc?.current_price ?? null,
    btcChange24hPct: btc?.price_change_percentage_24h ?? null,
    ethPriceUsd: eth?.current_price ?? null,
    ethChange24hPct: eth?.price_change_percentage_24h ?? null,
    solPriceUsd: sol?.current_price ?? null,
    solChange24hPct: sol?.price_change_percentage_24h ?? null,
    solVsBtc24hPct: classification.solVsBtc24hPct,
    solVsEth24hPct: classification.solVsEth24hPct,
    globalStateLabel: classification.globalStateLabel,
    globalStateSummary: classification.globalStateSummary,
    solanaStateLabel: classification.solanaStateLabel,
    solanaStateSummary: classification.solanaStateSummary,
    seriesJson: series,
  });

  return {
    written: true,
    apiCalls,
    globalStateLabel: classification.globalStateLabel,
    solanaStateLabel: classification.solanaStateLabel,
  };
}
