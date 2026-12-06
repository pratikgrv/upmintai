import { Router } from "express";
import { count, desc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.js";
import { getEnv } from "../env.js";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  const env = getEnv();
  let dbConnected = false;
  let lastIngestionAt: string | null = null;
  let totalSignals = 0;

  try {
    const db = getDb();
    const [latestRun] = await db
      .select({
        finishedAt: schema.ingestionRuns.finishedAt,
      })
      .from(schema.ingestionRuns)
      .where(eq(schema.ingestionRuns.status, "completed"))
      .orderBy(desc(schema.ingestionRuns.finishedAt))
      .limit(1);

    const [signalCount] = await db
      .select({ value: count() })
      .from(schema.detectedSignals)
      .where(eq(schema.detectedSignals.status, "active"));

    dbConnected = true;
    lastIngestionAt = latestRun?.finishedAt?.toISOString() ?? null;
    totalSignals = signalCount?.value ?? 0;
  } catch {
    dbConnected = false;
  }

  res.json({
    ok: dbConnected,
    dbConnected,
    lastIngestionAt,
    totalSignals,
    coingeckoPlan: env.COINGECKO_PLAN,
    hasCoinGeckoKey: Boolean(env.COINGECKO_API_KEY),
  });
});
