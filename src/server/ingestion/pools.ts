import { eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import { getCoinGeckoClient, paceRequest } from "../clients/coingecko.js";

export interface IngestPoolsResult {
  poolsUpserted: number;
  snapshotsWritten: number;
  apiCalls: number;
}

function toNum(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined) return null;
  const n = typeof val === "number" ? val : Number(val);
  return Number.isFinite(n) ? n : null;
}

export async function ingestSolanaPools(): Promise<IngestPoolsResult> {
  const cg = getCoinGeckoClient();
  const db = getDb();
  const now = new Date();
  let poolsUpserted = 0;
  let snapshotsWritten = 0;
  let apiCalls = 0;

  // Build mint -> assetId lookup from stored assets
  const assetRows = await db
    .select({ id: schema.assets.id, solanaMint: schema.assets.solanaMint })
    .from(schema.assets);
  const mintToAssetId = new Map<string, string>();
  for (const a of assetRows) {
    if (a.solanaMint) mintToAssetId.set(a.solanaMint, a.id);
  }

  for (const page of [1, 2, 3]) {
    const res = await cg.onchain.pools.megafilter.get({
      networks: "solana",
      include: "base_token,quote_token,dex",
      sort: "h24_volume_usd_desc",
      reserve_in_usd_min: 25000,
      h24_volume_usd_min: 50000,
      page,
    });
    apiCalls += 1;
    await paceRequest();

    const pools = res.data ?? [];
    if (pools.length === 0) break;

    const included = (res.included ?? []) as Array<{
      id?: string;
      type?: string;
      attributes?: { address?: string; name?: string };
    }>;
    const dexNames = new Map<string, string>();
    const tokenAddresses = new Map<string, string>();

    for (const inc of included) {
      if (inc.id && inc.type === "dex" && inc.attributes?.name) {
        dexNames.set(inc.id, inc.attributes.name);
      }
      if (inc.id && inc.type === "token" && inc.attributes?.address) {
        tokenAddresses.set(inc.id, inc.attributes.address);
      }
    }

    for (const pool of pools) {
      const attr = pool.attributes;
      if (!attr?.address) continue;

      const baseIdRef = pool.relationships?.base_token?.data?.id ?? "";
      const quoteIdRef = pool.relationships?.quote_token?.data?.id ?? "";
      const dexId = pool.relationships?.dex?.data?.id ?? "unknown";

      const baseMint =
        tokenAddresses.get(baseIdRef) ??
        baseIdRef.replace(/^solana_/, "") ??
        "";
      const quoteMint =
        tokenAddresses.get(quoteIdRef) ??
        quoteIdRef.replace(/^solana_/, "") ??
        "";
      const dexName = dexNames.get(dexId) ?? dexId;
      const baseAssetId = mintToAssetId.get(baseMint) ?? null;

      await db
        .insert(schema.dexPools)
        .values({
          address: attr.address,
          name: attr.name ?? attr.address,
          dexId,
          dexName,
          baseMint,
          quoteMint,
          baseAssetId,
          poolCreatedAt: attr.pool_created_at
            ? new Date(attr.pool_created_at)
            : null,
          lastSyncedAt: now,
        })
        .onConflictDoUpdate({
          target: schema.dexPools.address,
          set: {
            name: attr.name ?? attr.address,
            dexName,
            baseAssetId: baseAssetId ?? undefined,
            lastSyncedAt: now,
          },
        });
      poolsUpserted += 1;

      const reserve = toNum(attr.reserve_in_usd) ?? 0;
      const vol = attr.volume_usd;
      const txs = attr.transactions?.h24;

      await db.insert(schema.poolSnapshots).values({
        poolAddress: attr.address,
        observedAt: now,
        basePriceUsd: toNum(attr.base_token_price_usd),
        reserveInUsd: reserve,
        volume5mUsd: toNum(vol?.m5) ?? 0,
        volume1hUsd: toNum(vol?.h1) ?? 0,
        volume6hUsd: toNum(vol?.h6) ?? 0,
        volume24hUsd: toNum(vol?.h24) ?? 0,
        tx24hBuys: txs?.buys ?? 0,
        tx24hSells: txs?.sells ?? 0,
        buyers24h: txs?.buyers ?? 0,
        sellers24h: txs?.sellers ?? 0,
        fdvUsd: toNum(attr.fdv_usd),
        marketCapUsd: toNum(attr.market_cap_usd),
      });
      snapshotsWritten += 1;
    }
  }

  return { poolsUpserted, snapshotsWritten, apiCalls };
}

export async function getPoolSnapshotCoverageHours(): Promise<number> {
  const db = getDb();
  const rows = await db
    .select({ observedAt: schema.poolSnapshots.observedAt })
    .from(schema.poolSnapshots)
    .orderBy(schema.poolSnapshots.observedAt)
    .limit(1);

  if (rows.length === 0) return 0;
  const earliest = rows[0].observedAt.getTime();
  return Math.max(0, Math.round((Date.now() - earliest) / (1000 * 60 * 60)));
}
