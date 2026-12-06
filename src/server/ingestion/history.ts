import { and, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import { getCoinGeckoClient, paceRequest } from "../clients/coingecko.js";

export interface BackfillResult {
  assetsBackfilled: number;
  dailyRowsInserted: number;
  apiCalls: number;
}

export async function backfillSolanaHistory(
  maxAssets = 60,
): Promise<BackfillResult> {
  const cg = getCoinGeckoClient();
  const db = getDb();
  let assetsBackfilled = 0;
  let dailyRowsInserted = 0;
  let apiCalls = 0;

  // Pick tracked assets ordered by latest snapshot volume
  const assetList = await db
    .select({ id: schema.assets.id })
    .from(schema.assets)
    .limit(maxAssets);

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  for (const { id } of assetList) {
    // Skip if we already have >= 25 daily backfill points in the last 35 days
    const existingCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.marketSnapshots)
      .where(
        and(
          eq(schema.marketSnapshots.assetId, id),
          eq(schema.marketSnapshots.source, "market_chart_backfill"),
          gte(schema.marketSnapshots.observedAt, sevenDaysAgo),
        ),
      );

    if ((existingCount[0]?.count ?? 0) >= 5) continue;

    try {
      const chart = await cg.coins.marketChart.get(id, {
        vs_currency: "usd",
        days: "35",
        interval: "daily",
      });
      apiCalls += 1;
      await paceRequest();

      const prices = chart.prices ?? [];
      const mcaps = chart.market_caps ?? [];
      const vols = chart.total_volumes ?? [];

      const rowsToInsert: Array<typeof schema.marketSnapshots.$inferInsert> = [];
      for (let i = 0; i < vols.length; i++) {
        const [ts, vol] = vols[i];
        if (!Number.isFinite(ts) || !Number.isFinite(vol)) continue;
        const price = prices[i]?.[1] ?? null;
        const mcap = mcaps[i]?.[1] ?? null;
        rowsToInsert.push({
          assetId: id,
          observedAt: new Date(ts),
          priceUsd: price,
          marketCapUsd: mcap && mcap > 0 ? mcap : null,
          fdvUsd: null,
          volume24hUsd: vol,
          source: "market_chart_backfill",
        });
      }

      if (rowsToInsert.length > 0) {
        await db
          .insert(schema.marketSnapshots)
          .values(rowsToInsert)
          .onConflictDoNothing();
        dailyRowsInserted += rowsToInsert.length;
        assetsBackfilled += 1;
      }
    } catch {
      // Skip individual coin chart failures gracefully
    }
  }

  return { assetsBackfilled, dailyRowsInserted, apiCalls };
}
