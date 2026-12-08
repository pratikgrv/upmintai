import "dotenv/config";
import express from "express";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { healthRouter } from "./routes/health.js";
import { feedRouter } from "./routes/feed.js";
import { investigationsRouter } from "./routes/investigations.js";
import { reportsRouter } from "./routes/reports.js";
import { solanaRouter } from "./routes/solana.js";
import { trackRecordRouter } from "./routes/trackRecord.js";
import { getEnv } from "./env.js";
import { startScheduler } from "./scheduler.js";

const app = express();
const port = Number(process.env.PORT || 3001);

app.use(express.json());

app.use("/api/health", healthRouter);
app.use("/api/feed", feedRouter);
app.use("/api/investigations", investigationsRouter);
app.use("/api/reports", reportsRouter);
app.use("/api/solana", solanaRouter);
app.use("/api/track-record", trackRecordRouter);

// Serve built Vite client in production when dist/client exists
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, "../client");
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("/{*splat}", (_req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

// Express 5 error handler
app.use(
  (
    err: Error & { cause?: { message?: string; code?: string } },
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    const detail = err.cause?.message || err.cause?.code || err.message;
    console.error("[API Error]", detail, err);
    res.status(500).json({ error: detail || "Internal Server Error" });
  },
);

app.listen(port, () => {
  console.log(`[server] Express 5 listening on http://localhost:${port}`);
  const env = getEnv();
  if (env.ENABLE_SCHEDULER === "true") {
    startScheduler(env.INGEST_INTERVAL_MINUTES);
  }
});
