# upmintai — Solana Market Intelligence

Built for **Long Tail: A CoinGecko API Hackathon on Solana (Analytics, Data & Media track)**.

upmintai continuously ingests Solana ecosystem token, category, and DEX pool data from the **CoinGecko Analyst API**, runs deterministic anomaly & structure detectors, verifies live mint/pool state via **Solana Mainnet RPC**, and presents findings as plain-English research posts and daily briefings powered by **Vercel AI SDK + Gemini**.

---

## Stack
* **Frontend:** Vite + React 19 + TypeScript + Tailwind CSS v4 (`@tailwindcss/vite`) + Apache ECharts (`echarts/core`)
* **Backend:** Express 5 + TypeScript
* **Database:** PostgreSQL + Drizzle ORM (`postgres`)
* **Data:** `@coingecko/coingecko-typescript` (Analyst Plan) + Solana JSON-RPC (`fetch`)
* **AI Layer:** Vercel AI SDK (`ai` + `@ai-sdk/google` + `zod`)

---

## Quick Setup

1. **Install dependencies:**
   ```bash
   pnpm install
   ```

2. **Configure environment:**
   Copy `.env.example` to `.env` and fill in your credentials:
   * `DATABASE_URL` — PostgreSQL connection string (Neon, Supabase, or local Postgres)
   * `COINGECKO_API_KEY` — Your CoinGecko Analyst API key (`COINGECKO_PLAN="analyst"`)
   * `GEMINI_API_KEY` — Your Gemini API key for grounded plain-English explanations (optional; falls back to deterministic templates if omitted)
   * `SOLANA_RPC_URL` — Solana Mainnet RPC URL (defaults to `https://api.mainnet-beta.solana.com`)

3. **Push database schema:**
   ```bash
   pnpm db:push
   ```

4. **Ingest live Solana data + 30d history, run detectors, grade outcomes, and generate today's brief:**
   ```bash
   pnpm ingest --backfill
   pnpm analyze
   pnpm evaluate
   pnpm report
   ```

5. **Start development server (Vite `:5173` + Express `:3001`):**
   ```bash
   pnpm dev
   ```

6. **Production build & start:**
   ```bash
   pnpm build
   pnpm start
   ```

---

## CoinGecko API & Solana Integration
* **CoinGecko API:** Used for Solana token discovery (`/coins/megafilter`, `/coins/markets?ids=solana`), 35-day historical baselines (`/coins/{id}/market_chart`), Solana DEX pool telemetry (`/onchain/pools/megafilter`), `PumpSwap` / `Meteora DAMM v2` liquidity events (`/liquidity_events`), Beta top holders (`/top_holders`), and news (`/news`).
* **Solana Onchain Verification:** Investigation pages verify token mint supply (`getTokenSupply`) and DEX pool account existence (`getAccountInfo`) directly against Solana Mainnet RPC.

*Powered by CoinGecko API.*
