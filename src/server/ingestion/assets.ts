import { eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import { getCoinGeckoClient, paceRequest } from "../clients/coingecko.js";

export const SOLANA_CATEGORIES: Array<{ slug: string; name: string }> = [
  { slug: "solana-meme-coins", name: "Solana Meme" },
  { slug: "decentralized-finance-defi", name: "Solana DeFi" },
  { slug: "depin", name: "Solana DePIN" },
  { slug: "artificial-intelligence", name: "Solana AI" },
  { slug: "liquid-staking-tokens", name: "Solana LSTs" },
  { slug: "real-world-assets-rwa", name: "Solana RWA" },
];

export interface IngestAssetsResult {
  assetsUpserted: number;
  snapshotsWritten: number;
  apiCalls: number;
}

export async function ingestSolanaAssets(): Promise<IngestAssetsResult> {
  const cg = getCoinGeckoClient();
  const db = getDb();
  const now = new Date();
  let assetsUpserted = 0;
  let snapshotsWritten = 0;
  let apiCalls = 0;

  // 1. Explicitly fetch native SOL (excluded by /coins/megafilter asset_platform_id=solana)
  const solMarkets = await cg.coins.markets.get({
    vs_currency: "usd",
    ids: "solana",
    price_change_percentage: "1h,24h,7d",
  });
  apiCalls += 1;
  await paceRequest();

  for (const coin of solMarkets) {
    if (!coin.id) continue;
    await db
      .insert(schema.assets)
      .values({
        id: coin.id,
        symbol: coin.symbol ?? "sol",
        name: coin.name ?? "Solana",
        solanaMint: "So11111111111111111111111111111111111111112",
        imageUrl: coin.image ?? null,
        isNativeSol: true,
        lastSyncedAt: now,
      })
      .onConflictDoUpdate({
        target: schema.assets.id,
        set: {
          symbol: coin.symbol ?? "sol",
          name: coin.name ?? "Solana",
          imageUrl: coin.image ?? null,
          lastSyncedAt: now,
        },
      });
    assetsUpserted += 1;

    await db
      .insert(schema.marketSnapshots)
      .values({
        assetId: coin.id,
        observedAt: now,
        priceUsd: coin.current_price ?? null,
        marketCapUsd: coin.market_cap ?? null,
        fdvUsd: coin.fully_diluted_valuation ?? null,
        volume24hUsd: coin.total_volume ?? 0,
        priceChange1h:
          (coin as unknown as { price_change_percentage_1h_in_currency?: number })
            .price_change_percentage_1h_in_currency ?? null,
        priceChange24h: coin.price_change_percentage_24h ?? null,
        priceChange7d:
          (coin as unknown as { price_change_percentage_7d_in_currency?: number })
            .price_change_percentage_7d_in_currency ?? null,
        circulatingSupply: coin.circulating_supply ?? null,
        source: "snapshot",
      })
      .onConflictDoNothing();
    snapshotsWritten += 1;
  }

  // 2. Fetch top Solana tokens per curated category via /coins/megafilter
  for (const cat of SOLANA_CATEGORIES) {
    const coins = await cg.get<
      Array<{
        id?: string;
        symbol?: string;
        name?: string;
        image?: string;
        current_price?: number;
        market_cap?: number;
        fully_diluted_valuation?: number;
        total_volume?: number;
        price_change_percentage_1h_in_currency?: number;
        price_change_percentage_24h?: number;
        price_change_percentage_24h_in_currency?: number;
        price_change_percentage_7d_in_currency?: number;
        circulating_supply?: number;
      }>
    >("/coins/megafilter", {
      query: {
        vs_currency: "usd",
        asset_platform_id: "solana",
        category: cat.slug,
        order: "volume_desc",
        price_change_percentage: "1h,24h,7d",
        page: 1,
      },
    });
    apiCalls += 1;
    await paceRequest();

    for (const coin of coins) {
      if (!coin.id) continue;

      await db
        .insert(schema.assets)
        .values({
          id: coin.id,
          symbol: coin.symbol ?? "",
          name: coin.name ?? coin.id,
          imageUrl: coin.image ?? null,
          isNativeSol: false,
          lastSyncedAt: now,
        })
        .onConflictDoUpdate({
          target: schema.assets.id,
          set: {
            symbol: coin.symbol ?? "",
            name: coin.name ?? coin.id,
            imageUrl: coin.image ?? null,
            lastSyncedAt: now,
          },
        });
      assetsUpserted += 1;

      await db
        .insert(schema.assetCategories)
        .values({
          assetId: coin.id,
          categorySlug: cat.slug,
          categoryName: cat.name,
        })
        .onConflictDoNothing();

      await db
        .insert(schema.marketSnapshots)
        .values({
          assetId: coin.id,
          observedAt: now,
          priceUsd: coin.current_price ?? null,
          marketCapUsd: coin.market_cap ?? null,
          fdvUsd: coin.fully_diluted_valuation ?? null,
          volume24hUsd: coin.total_volume ?? 0,
          priceChange1h: coin.price_change_percentage_1h_in_currency ?? null,
          priceChange24h:
            coin.price_change_percentage_24h_in_currency ??
            coin.price_change_percentage_24h ??
            null,
          priceChange7d: coin.price_change_percentage_7d_in_currency ?? null,
          circulatingSupply: coin.circulating_supply ?? null,
          source: "snapshot",
        })
        .onConflictDoNothing();
      snapshotsWritten += 1;
    }
  }

  // 3. Populate missing Solana mint addresses for newly discovered assets (capped per run)
  const missingMints = await db
    .select({ id: schema.assets.id })
    .from(schema.assets)
    .where(eq(schema.assets.isNativeSol, false))
    .limit(25);

  for (const row of missingMints) {
    const existing = await db
      .select({ solanaMint: schema.assets.solanaMint })
      .from(schema.assets)
      .where(eq(schema.assets.id, row.id))
      .limit(1);

    if (existing[0]?.solanaMint) continue;

    try {
      const detail = await cg.coins.getID(row.id, {
        localization: false,
        tickers: false,
        market_data: false,
        sparkline: false,
      });
      apiCalls += 1;
      await paceRequest();

      const mint = detail.platforms?.solana ?? null;
      const hasSupply = Boolean(
        (detail as unknown as { has_supply_breakdown?: boolean })
          .has_supply_breakdown,
      );
      if (mint || hasSupply) {
        await db
          .update(schema.assets)
          .set({
            solanaMint: mint,
            hasSupplyBreakdown: hasSupply,
          })
          .where(eq(schema.assets.id, row.id));
      }
    } catch {
      // Ignore individual coin metadata failures
    }
  }

  return { assetsUpserted, snapshotsWritten, apiCalls };
}
