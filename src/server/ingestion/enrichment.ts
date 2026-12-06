import { getCoinGeckoClient, paceRequest } from "../clients/coingecko.js";
import type { InvestigationEnrichment } from "../../shared/types.js";

const LP_EVENT_SUPPORTED_DEXES = new Set([
  "pumpswap",
  "pump-swap",
  "meteora-damm-v2",
  "meteora_damm_v2",
]);

export async function fetchSignalEnrichment(params: {
  coinId?: string | null;
  solanaMint?: string | null;
  poolAddress?: string | null;
  dexId?: string | null;
  dexName?: string | null;
  snapshotHoursCollected: number;
}): Promise<InvestigationEnrichment> {
  const cg = getCoinGeckoClient();
  const enrichment: InvestigationEnrichment = {
    liquidityHistoryStatus:
      params.poolAddress && params.snapshotHoursCollected >= 20
        ? "available"
        : params.poolAddress
          ? "collecting"
          : "not_applicable",
    snapshotHoursCollected: params.snapshotHoursCollected,
    newsItems: [],
  };

  // 1. CoinGecko News check (if coinId is known)
  if (params.coinId) {
    try {
      const newsRes = await cg.news.get({
        coin_id: params.coinId,
        per_page: 5,
        page: 1,
      });
      await paceRequest();
      const items = (newsRes ?? []) as Array<{
        title?: string;
        url?: string;
        updated_at?: string;
        news_site?: string;
      }>;
      enrichment.newsItems = items
        .filter((n) => n.title && n.url)
        .slice(0, 4)
        .map((n) => ({
          title: n.title!,
          url: n.url!,
          publishedAt: n.updated_at ?? null,
          source: n.news_site ?? null,
        }));
    } catch {
      // News endpoint optional
    }
  }

  // 2. LP Events for PumpSwap / Meteora DAMM v2 pools only
  if (
    params.poolAddress &&
    params.dexId &&
    LP_EVENT_SUPPORTED_DEXES.has(params.dexId.toLowerCase())
  ) {
    try {
      const lpRes = await cg.onchain.networks.pools.liquidityEvents.get(
        params.poolAddress,
        { network: "solana", per_page: 30 },
      );
      await paceRequest();
      const events = lpRes.data ?? [];
      const cutoff = Date.now() - 24 * 60 * 60 * 1000;
      let addCount24h = 0;
      let removeCount24h = 0;
      let netUsd24h = 0;

      for (const ev of events) {
        const attr = ev.attributes;
        if (!attr?.block_timestamp) continue;
        if (new Date(attr.block_timestamp).getTime() < cutoff) continue;
        const usd = Number(attr.volume_in_usd ?? 0);
        if (attr.kind === "add") {
          addCount24h += 1;
          if (Number.isFinite(usd)) netUsd24h += usd;
        } else if (attr.kind === "remove") {
          removeCount24h += 1;
          if (Number.isFinite(usd)) netUsd24h -= usd;
        }
      }

      enrichment.lpEventsSummary = {
        supported: true,
        dexName: params.dexName ?? params.dexId,
        addCount24h,
        removeCount24h,
        netUsd24h,
      };
    } catch {
      enrichment.lpEventsSummary = {
        supported: false,
        dexName: params.dexName ?? params.dexId ?? "Unknown",
        addCount24h: 0,
        removeCount24h: 0,
        netUsd24h: null,
      };
    }
  }

  // 3. Optional Top Holders (Beta) & Top Traders (Beta) for Solana mints
  const SKIP_MINTS = new Set([
    "So11111111111111111111111111111111111111112",
    "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
  ]);

  if (params.solanaMint && !SKIP_MINTS.has(params.solanaMint)) {
    try {
      const holdersRes = await cg.onchain.networks.tokens.topHolders.get(
        params.solanaMint,
        { network: "solana", holders: "10" },
      );
      await paceRequest();
      const list = (holdersRes.data?.attributes?.holders ?? []) as Array<{
        percentage?: string | number;
      }>;
      const top10Pct = list.reduce(
        (acc, h) => acc + (Number(h.percentage ?? 0) || 0),
        0,
      );
      enrichment.topHoldersSummary = {
        available: list.length > 0,
        top10Pct: list.length > 0 ? Number(top10Pct.toFixed(2)) : null,
        note: "Beta holder data from CoinGecko Onchain API.",
      };
    } catch {
      enrichment.topHoldersSummary = {
        available: false,
        top10Pct: null,
        note: "Holder concentration data unavailable for this mint.",
      };
    }

    try {
      const tradersRes = await cg.get<{
        data?: {
          attributes?: {
            traders?: Array<{
              address?: string;
              label?: string | null;
              realized_pnl_usd?: string | number | null;
              token_balance?: string | number | null;
              total_buy_usd?: string | number | null;
              total_sell_usd?: string | number | null;
              explorer_url?: string;
            }>;
          };
        };
      }>(`/onchain/networks/solana/tokens/${params.solanaMint}/top_traders`, {
        query: { traders: "10", sort: "realized_pnl_usd_desc" },
      });
      await paceRequest();

      const rawTraders = tradersRes.data?.attributes?.traders ?? [];
      const parsed = rawTraders
        .filter((t) => t.address)
        .map((t) => {
          const bal = Number(t.token_balance ?? 0);
          return {
            address: t.address!,
            label: t.label ?? null,
            realizedPnlUsd: Number(t.realized_pnl_usd ?? 0) || 0,
            totalBuyUsd: Number(t.total_buy_usd ?? 0) || 0,
            totalSellUsd: Number(t.total_sell_usd ?? 0) || 0,
            stillHolding: Number.isFinite(bal) && bal > 0,
            explorerUrl:
              t.explorer_url ?? `https://solscan.io/account/${t.address}`,
          };
        });

      const stillHoldingCount = parsed.filter((t) => t.stillHolding).length;
      const totalRealizedPnlUsd = parsed.reduce(
        (acc, t) => acc + t.realizedPnlUsd,
        0,
      );

      enrichment.topTradersSummary = {
        available: parsed.length > 0,
        traderCount: parsed.length,
        stillHoldingCount,
        exitedCount: parsed.length - stillHoldingCount,
        totalRealizedPnlUsd,
        traders: parsed.slice(0, 5),
        note: "Top realized-PnL traders on Solana (CoinGecko Onchain Beta).",
      };
    } catch {
      enrichment.topTradersSummary = {
        available: false,
        traderCount: 0,
        stillHoldingCount: 0,
        exitedCount: 0,
        totalRealizedPnlUsd: 0,
        traders: [],
        note: "Top traders data unavailable for this token (Beta coverage).",
      };
    }
  }

  return enrichment;
}
