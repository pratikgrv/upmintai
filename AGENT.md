# AGENT.md — Solana Market Intelligence Platform

> **Single Source of Truth** for architecture, requirements, CoinGecko API integration, business logic, screens, APIs, components, entry points, and coding standards.
> Do not write application code that contradicts this specification without updating `AGENT.md` first.

---

## 1. Project Overview & Hackathon Scope

* **Name:** Solana Market Intelligence Platform (*Working title: Long Tail Pulse*)
* **Hackathon:** Long Tail: A CoinGecko API Hackathon on Solana — **Analytics, Data & Media** track
* **Core Purpose:** Continuously ingest Solana market and DEX pool data from CoinGecko, detect meaningful structural movements using deterministic math, investigate the drivers, and present findings as readable, verifiable, non-hype research posts and daily briefings.
* **Not a Price Tracker:** Never turn this into a 500-row token screener, trading terminal, or wallet portfolio tracker. Every screen serves the workflow:
  **`Discover (Feed) → Investigate (Dossier) → Understand (Daily Brief)`**

### Phased Topic Strategy
* **Topic A (MVP — Build First):** **Solana Sector, Token & DEX Pool Movements**
  1. Volume Anomaly Detection (Asset & Solana Category level)
  2. Category Momentum & Market Concentration (relative to `SOL` + Top-3/Top-10 share & HHI)
  3. Liquidity & Volume Divergence (DEX Pool VLR, 1h acceleration, buyer/seller breadth, stored liquidity deltas, and `PumpSwap`/`Meteora DAMM v2` LP events)
* **Topic B (Modular Extension — Phase 2):** **Solana Smart-Money & Wallet Intelligence**
  * Built into the same `detected_signals` / `investigations` / `reports` pipeline using `/onchain/networks/solana/tokens/{mint}/top_traders`, `/wallets/{address}/pnl`, `/trades`, and `/balances`.
* **Out of Scope (MVP):** Article editor, social/commenting features, swap execution, portfolio tracking, multi-chain expansion, unverified price predictions, or investment advice.

---

## 2. Tech Stack & Minimal Dependencies

Use **`pnpm`** in a **single lightweight TypeScript repository** (no Next.js, no Redis/BullMQ, no PostCSS config, no heavy RPC SDK bloat).

### Runtime Dependencies
* **Frontend:** `react`, `react-dom`, `echarts` (tree-shaken via `echarts/core`), `lucide-react`
* **Backend API:** `express` (**v5** — native async error handling)
* **Database:** `drizzle-orm`, `postgres` (connects to Neon / Supabase PostgreSQL via `DATABASE_URL`)
* **CoinGecko Data:** `@coingecko/coingecko-typescript` (official typed SDK — Analyst Plan `environment: "pro"`)
* **AI Explanation Layer:** `ai`, `@ai-sdk/google`, `zod` (Vercel AI SDK `generateText` + `Output.object`)
* **Env Loader:** `dotenv`
* **Solana Onchain Verification:** Native Node `fetch` JSON-RPC helper (`getTokenSupply`, `getAccountInfo`) against `SOLANA_RPC_URL` — zero external Solana SDK dependency required.

### Dev Dependencies
* `vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite` (Tailwind CSS v4 CSS-first setup — no `tailwind.config.js` or `postcss.config.mjs`)
* `typescript`, `tsx`, `drizzle-kit`, `@types/express`, `@types/node`, `@types/react`, `@types/react-dom`

---

## 3. Repository Structure & Entry Points

```text
long_tail/
├── AGENT.md                        # This specification
├── package.json                    # pnpm scripts & minimal dependencies
├── tsconfig.json                   # Base TypeScript config (strict)
├── tsconfig.server.json            # Server & jobs build config
├── vite.config.ts                  # Vite + React + @tailwindcss/vite + /api proxy
├── drizzle.config.ts               # Drizzle Kit PostgreSQL config
├── index.html                      # Vite HTML entry
├── .env.example                    # Required environment variables template
├── .gitignore                      # Excludes .env, node_modules, dist
└── src/
    ├── shared/                     # Shared pure types & Zod schemas (client + server)
    │   ├── types.ts                # API response contracts & signal enums
    │   └── schemas.ts              # Zod validation schemas (AI output, API queries)
    ├── server/
    │   ├── index.ts                # ENTRY: Express 5 HTTP server (/api/* + prod static files)
    │   ├── env.ts                  # Server-only Zod env validation
    │   ├── db/
    │   │   ├── index.ts            # Drizzle + postgres client
    │   │   └── schema.ts           # PostgreSQL tables (13 core entities)
    │   ├── clients/
    │   │   ├── coingecko.ts        # Official CoinGecko SDK wrapper + rate-limit pacing
    │   │   ├── solanaRpc.ts        # Lightweight JSON-RPC verification helper
    │   │   └── aiExplainer.ts      # Vercel AI SDK + Gemini structured JSON generator
    │   ├── ingestion/
    │   │   ├── assets.ts           # Solana asset discovery + category mapping + native SOL
    │   │   ├── history.ts          # 30d /market_chart & pool /ohlcv backfill
    │   │   ├── pools.ts            # Solana DEX pools snapshot collector
    │   │   └── enrichment.ts       # Signal-triggered LP events, news, insights & holders
    │   ├── detectors/
    │   │   ├── runner.ts           # Orchestrates detectors -> DetectedSignals -> Investigations
    │   │   ├── volumeAnomaly.ts    # Rolling 7d/30d mean, std dev, z-score, persistence
    │   │   ├── categoryMomentum.ts # Sector rotation vs SOL + Top-3/10 share + HHI
    │   │   └── liquidityStress.ts  # Pool VLR, 1h accel, buyer/seller breadth, snapshot ΔL
    │   ├── reports/
    │   │   └── dailyReport.ts      # Aggregates stored signals + global backdrop into Report
    │   └── routes/
    │       ├── health.ts           # GET /api/health
    │       ├── feed.ts             # GET /api/feed
    │       ├── categories.ts       # GET /api/categories
    │       ├── investigations.ts   # GET /api/investigations/:slug
    │       ├── reports.ts          # GET /api/reports/latest & /api/reports/:date
    │       └── solana.ts           # GET /api/solana/verify/:address
    ├── jobs/
    │   ├── ingest.ts               # ENTRY: `pnpm ingest` (--backfill optional)
    │   ├── analyze.ts              # ENTRY: `pnpm analyze` (detectors + AI explanations)
    │   └── report.ts               # ENTRY: `pnpm report` (daily intelligence brief)
    └── client/
        ├── main.tsx                # ENTRY: React 19 mount
        ├── index.css               # `@import "tailwindcss";` + clean typography tokens
        ├── App.tsx                 # Lightweight 3-route shell + top navigation
        ├── lib/
        │   └── api.ts              # Typed fetch wrappers for /api/*
        ├── hooks/
        │   └── useRoute.ts         # Minimal History API router (no heavy router dep)
        ├── components/
        │   ├── Layout.tsx          # Header, sync status pill, CoinGecko attribution footer
        │   ├── SignalCard.tsx      # Feed card: factual headline, quality badge, key metrics
        │   ├── EChartBox.tsx       # Reusable tree-shaken ECharts React wrapper
        │   ├── EvidenceTable.tsx   # Sortable/clean contributor & baseline receipts table
        │   ├── SolanaVerifyBox.tsx # Live Solana RPC mint/pool verification card
        │   ├── MethodologyBox.tsx  # Formula, endpoints used, sample size & limitations
        │   └── EmptyState.tsx      # Honest collecting / no-signal state
        └── pages/
            ├── FeedPage.tsx        # Screen 1: Market Intelligence Feed
            ├── InvestigationPage.tsx # Screen 2: 6-Part Investigation Dossier
            └── ReportPage.tsx      # Screen 3: Daily Solana Intelligence Brief
```

### `pnpm` Scripts
* `pnpm dev` — Starts Express 5 (`tsx watch src/server/index.ts` on `:3001`) + Vite (`:5173` with `/api` proxy) concurrently.
* `pnpm build` — Builds Vite client (`dist/client`) and compiles server TypeScript (`dist/server`).
* `pnpm start` — Runs production Express 5 serving `/api/*` and `dist/client`.
* `pnpm typecheck` — `tsc --noEmit` across client and server.
* `pnpm db:push` / `pnpm db:studio` — Pushes Drizzle schema to PostgreSQL / opens Drizzle Studio.
* `pnpm ingest` — Runs live CoinGecko snapshot ingestion (plus `--backfill` for 30d history).
* `pnpm analyze` — Runs deterministic detectors and generates grounded AI explanations.
* `pnpm report` — Compiles the Daily Solana Market Intelligence Report from stored analytics.

---

## 4. CoinGecko API Integration, Verified Capabilities & Limitations

### Authentication & Plan Quotas
* **Plan:** CoinGecko **Analyst** (`500,000 call credits/month`, `500 requests/min`, `13 years` historical access).
* **SDK Setup:** Always use `@coingecko/coingecko-typescript` (`proAPIKey: env.COINGECKO_API_KEY`, `environment: env.COINGECKO_PLAN === "demo" ? "demo" : "pro"`, `maxRetries: 2`). Never expose keys to `src/client/`.
* **Call Budget Target:** ~40,000 credits/month (~8% of Analyst quota) via scheduled ingestion (`15–30 min`) + signal-triggered forensics.

### Verified Endpoints Used in Topic A
| Purpose | Endpoint | Plan | Key Notes & Verified Constraints |
| :--- | :--- | :--- | :--- |
| Solana tokens & metrics | `/coins/megafilter` | Analyst+ | Filter `asset_platform_id=solana`, `category`, `vs_currency=usd`. **Excludes native `solana` coin.** 20/page. |
| Native SOL benchmark | `/coins/markets` | All paid | Query `ids=solana` explicitly on every run. |
| Token metadata & categories | `/coins/{id}` | All paid | Returns `categories[]`, `platforms.solana` mint address, `has_supply_breakdown`. |
| 30d / 7d historical baselines | `/coins/{id}/market_chart` | All paid (full range Analyst+) | `days=35&interval=daily` and `days=7` (hourly). Values may settle/revise for up to 2 days. |
| Supply overhang check | `/coins/{id}/supply_breakdown` | Analyst+ | Only call when `has_supply_breakdown === true`; inspect `non_circulating_wallets.anomaly`. |
| Solana DEX pool discovery | `/onchain/pools/megafilter` | Analyst+ | `networks=solana`, `include=base_token,quote_token,dex`. **`no_honeypot` is NOT supported on Solana** — use `checks=on_coingecko` or `reserve_in_usd_min`. |
| Top & new Solana pools | `/onchain/networks/solana/pools`, `/new_pools`, `/trending_pools` | All paid | `reserve_in_usd`, `volume_usd.{m5,m15,m30,h1,h6,h24}`, `transactions.{buys,sells,buyers,sellers}`. |
| Pool historical candles | `/onchain/networks/solana/pools/{pool_address}/ohlcv/{timeframe}` | Analyst+ (Sep 2021+) | Gives historical **price & volume**, NOT historical `reserve_in_usd`. |
| Pool LP forensics | `/onchain/networks/solana/pools/{pool_address}/liquidity_events` | Analyst+ | **ONLY supports `PumpSwap` and `Meteora DAMM v2` on Solana** (other DEXes return `400`). May 2026+ history. |
| Holder context (optional) | `/onchain/networks/solana/tokens/{address}/top_holders`, `/holders_chart` | Analyst+ (Beta) | Max 40 holders on Solana. Marked **Beta** — treat as optional investigation enrichment. |
| Catalyst & macro context | `/news`, `/insights`, `/search/trending`, `/global`, `/global/fear_and_greed_chart` | Analyst+ (`news`, `insights`, `fear_and_greed_chart`) | Attached as verifiable context on Investigation & Report pages. |

### Verified Limitations & Mandatory Handling Rules
1. **No historical pool `reserve_in_usd` endpoint across all DEXes:**
   * Persist `pool_snapshots` every 15–30 minutes in PostgreSQL.
   * Before $\ge 24\text{h}$ of snapshots exist for a pool, Liquidity Divergence uses cross-sectional **VLR** ($V_{24h} / L$) + **1h acceleration**, and sets `liquidityHistoryStatus: "collecting"`. Never fabricate historical liquidity deltas.
2. **`/coins/categories` is global (multi-chain) & snapshot-only:**
   * Build **Solana-only category metrics** bottom-up by aggregating tracked Solana `asset_categories` joined with `market_snapshots` / `market_chart` history. Always track `mcap_covered_count` vs. `active_asset_count` when `market_cap` is `null`.
3. **Unverified long-tail fields:**
   * Treat `null` market cap/FDV explicitly; never coerce `null` to `0` in ratio denominators.

---

## 5. Requirement Flow & Deterministic Business Logic

**AI never detects signals.** All detection runs deterministically in `src/server/detectors/` and writes verifiable numbers to PostgreSQL before Gemini summarizes anything.

### Detector 1: Volume Anomaly (`volumeAnomaly.ts`)
* **Scope:** Individual Solana assets (`avg_7d_volume >= $100,000`) & Solana categories (`avg_7d_volume >= $1,000,000`).
* **Baseline Requirement:** Minimum 5 daily observations in trailing `[t-7d, t-1d]` (plus 30d `[t-30d, t-1d]` when available).
* **Math:**
  * $\mu_{7d} = \frac{1}{n}\sum V_i$, $\sigma_{7d} = \sqrt{\frac{1}{n}\sum (V_i - \mu_{7d})^2}$
  * $z_{7d} = \frac{V_{24h} - \mu_{7d}}{\max(\sigma_{7d}, 0.15 \cdot \mu_{7d})}$ (volatility floor avoids division-by-zero on flat series)
  * $R_{7d} = \frac{V_{24h}}{\mu_{7d}}$, $R_{30d} = \frac{V_{24h}}{\mu_{30d}}$
  * **Persistence:** Count of recent hourly points (from 7d hourly chart) exceeding $1.5 \times \mu_{7d}$.
* **Trigger:** $z_{7d} \ge 2.0$ AND $R_{7d} \ge 1.8$.

### Detector 2: Category Momentum & Concentration (`categoryMomentum.ts`)
* **Scope:** Curated/discovered Solana sectors (e.g., `solana-meme-coins`, `decentralized-finance-defi`, `depin`, `artificial-intelligence`, `liquid-staking-tokens`, `real-world-assets-rwa`).
* **Math:**
  * Category 24h & 7d volume change vs. native `SOL` and overall tracked Solana ecosystem volume.
  * **Concentration:** Sort assets in category by 24h volume descending:
    * $\text{Top3Share} = \frac{\sum_{i=1}^{3} V_i}{\sum V}$, $\text{Top10Share}$, and $\text{HHI} = \sum s_i^2$.
  * **Classification Tag:** `broad_rotation` ($\text{Top3Share} < 0.65$ and $\ge 4$ assets with $R_{7d} \ge 1.5$) vs. `concentrated_move` ($\text{Top3Share} \ge 0.75$).
* **Trigger:** Sector volume share expands by $\ge +20\%$ vs. 7d average OR relative 24h volume growth beats SOL ecosystem baseline by $\ge +35\%$ with $\ge 3$ active tokens.

### Detector 3: Liquidity & Volume Divergence (`liquidityStress.ts`)
* **Scope:** Solana DEX pools with `reserve_in_usd >= $25,000` and `volume_24h_usd >= $50,000`.
* **Math:**
  * **Turnover Ratio:** $\text{VLR}_{24h} = \frac{V_{24h}}{\text{reserve\_in\_usd}}$
  * **Short-Term Pace:** $\text{Accel}_{1h} = \frac{V_{1h} \times 24}{\max(V_{24h}, 1)}$
  * **Buyer/Seller Breadth:** `buys_24h / max(sells_24h, 1)` and `buyers_24h / max(sellers_24h, 1)`
  * **Snapshot Divergence** *(active once pool has stored snapshot $\ge 20\text{h}$ old)*: $\Delta V_{24h}\%$ vs. $\Delta L_{24h}\%$.
  * **LP Forensics:** If `dex_id` is `pumpswap` or `meteora-damm-v2` (PumpSwap / Meteora DAMM v2), query `/liquidity_events` to compute net USD liquidity added/removed over 24h.
* **Trigger:** $\text{VLR}_{24h} \ge 5.0$ (with $\text{Accel}_{1h} \ge 1.2$ or snapshot spread $\Delta V\% - \Delta L\% \ge 80\%$).
* **Guardrail:** Never label high VLR as "manipulation" or "healthy" — frame strictly as *execution sensitivity / turnover divergence requiring further investigation*.

---

## 6. Database Schema (PostgreSQL + Drizzle ORM)

Defined in `src/server/db/schema.ts`:

1. `assets` — `id` (PK, CoinGecko ID), `symbol`, `name`, `solana_mint` (indexed, nullable), `image_url`, `decimals`, `is_native_sol`, `has_supply_breakdown`, `first_seen_at`, `last_synced_at`
2. `asset_categories` — `asset_id` (FK), `category_slug`, `category_name` (composite PK)
3. `market_snapshots` — `id`, `asset_id` (FK), `observed_at` (indexed), `price_usd`, `market_cap_usd` (nullable), `fdv_usd` (nullable), `volume_24h_usd`, `price_change_1h`, `price_change_24h`, `price_change_7d`, `circulating_supply`, `source` (`snapshot` | `market_chart_backfill`)
4. `ohlcv_records` — `id`, `subject_type` (`asset` | `pool`), `subject_id`, `timeframe` (`1d` | `1h`), `timestamp`, `open`, `high`, `low`, `close`, `volume_usd`
5. `dex_pools` — `address` (PK), `name`, `dex_id`, `dex_name`, `base_mint`, `quote_mint`, `base_asset_id` (nullable FK), `pool_created_at`, `first_seen_at`, `last_synced_at`
6. `pool_snapshots` — `id`, `pool_address` (FK), `observed_at` (indexed), `base_price_usd`, `reserve_in_usd`, `volume_5m_usd`, `volume_1h_usd`, `volume_6h_usd`, `volume_24h_usd`, `tx_24h_buys`, `tx_24h_sells`, `buyers_24h`, `sellers_24h`, `fdv_usd`, `market_cap_usd`
7. `metric_observations` — `id`, `scope_type` (`category` | `ecosystem`), `scope_id`, `observed_at`, `total_volume_24h_usd`, `total_mcap_usd`, `active_asset_count`, `mcap_covered_count`, `top3_volume_share`, `top10_volume_share`, `hhi_volume`
8. `detected_signals` — `id`, `topic` (`market_movements` | `wallets`), `detector_type`, `subject_type` (`asset` | `category` | `pool` | `wallet`), `subject_id`, `title`, `quality_tag`, `severity_score` (0–100), `confidence` (`high` | `medium` | `low`), `detection_window`, `baseline_window`, `detected_at`, `status` (`active` | `resolved`)
9. `signal_evidence` — `id`, `signal_id` (FK), `metric_name`, `observed_value`, `baseline_value`, `delta_pct`, `z_score`, `sample_size`, `notes`
10. `investigations` — `id`, `signal_id` (FK unique), `slug` (unique), `headline`, `contributors_json`, `historical_series_json`, `enrichment_json` (LP events, holders, news/insights), `methodology_json`, `ai_explanation_json`, `ai_model`, `generated_at`
11. `reports` — `id`, `report_date` (unique `YYYY-MM-DD`), `headline`, `overall_metrics_json`, `macro_backdrop_json`, `category_summary_json`, `ai_model`, `generated_at`
12. `report_sections` — `id`, `report_id` (FK), `section_type` (`observed_data` | `analytical_interpretation` | `open_questions`), `sort_order`, `title`, `body_markdown`, `linked_signal_ids_json`
13. `ingestion_runs` — `id`, `job_name`, `status` (`running` | `completed` | `failed`), `records_written`, `api_calls_estimated`, `error_message`, `started_at`, `finished_at`

---

## 7. Backend REST API Contracts (`src/server/routes/`)

All endpoints return JSON and handle async errors natively via Express 5.

* `GET /api/health`
  * Returns `{ ok, dbConnected, lastIngestionAt, totalSignals, coingeckoPlan }`.
* `GET /api/feed?topic=market_movements&detector=&quality=&limit=30`
  * Returns `{ ecosystemOverview: { solPriceUsd, solChange24h, activeSignalsCount, topCategory, lastSyncedAt, snapshotCoverageHours }, signals: FeedSignalItem[] }`.
* `GET /api/categories`
  * Returns latest `metric_observations` per Solana category sorted by 24h volume & relative momentum vs. SOL.
* `GET /api/investigations/:slug`
  * Returns full 6-part investigation dossier: signal metadata, `evidence[]`, `contributors[]`, `historicalSeries` (for ECharts), `enrichment` (LP events, optional holders, news/insights), `methodology`, and `aiExplanation`.
* `GET /api/reports/latest` & `GET /api/reports/:date`
  * Returns report metadata, macro backdrop, Solana category leaderboard data, ordered `sections[]` (`observed_data`, `analytical_interpretation`, `open_questions`), and linked signal summaries.
* `GET /api/solana/verify/:address?kind=mint|pool`
  * Queries `SOLANA_RPC_URL` live (`getTokenSupply` for mint, `getAccountInfo` for pool) and returns `{ verified, network: "mainnet-beta", address, supply?, decimals?, ownerProgram?, checkedAt }`.

---

## 8. Frontend Screens, User Flow & Components (`src/client/`)

### Design Direction & Plain-English Language Rules
* Clean, calm **editorial research** aesthetic (light-first neutral paper/slate surface with crisp typography, tabular numbers, muted status badges, generous whitespace).
* **Write for normal Solana users and everyday traders — NOT quants.** Keep the statistical rigor under the hood and in `MethodologyBox`, while keeping every visible label, headline, and card metric instantly understandable:
  * Use **`Unusual Volume`** instead of `Volume Anomaly`
  * Use **`Sector Heating Up`** instead of `Category Momentum`
  * Use **`Heavy Trading, Thin Pool`** instead of `Liquidity Divergence`
  * Use **`2.4× normal volume`** instead of `Z-Score: +2.7σ` on feed cards (show Z-score inside `MethodologyBox`)
  * Use **`Volume vs Pool Size: 9.2×`** instead of `Turnover (VLR)`
  * Use **`Most tokens moving`** vs. **`Driven by 1–3 tokens (81%)`** instead of `HHI` or `Broad Rotation`
* **No** neon crypto hype, **no** excessive animations, **no** buy/sell buttons, **no** cluttered 12-card grids.
* Persistent **CoinGecko API Attribution** in header/footer and methodology panels.

### Screen 1: `FeedPage.tsx` (`/`) — *Discover*
* **Components:** `Layout`, `EcosystemStrip`, `SectorPulseTable`, `FilterBar` (Topic: `Market Movements` / `Wallets (Phase 2)`, Plain-English Signal type, Structure tag), `SignalCard[]`, `EmptyState`.
* **Card Contents:** Plain-English signal badge, structure tag (`Most tokens moving`, `Driven by Top 3`, `Thin pool`), timestamp, simple factual headline, 2-line everyday explanation, 7-day mini bar strip, 3–4 readable metric chips (`Today's Vol`, `7d Normal Avg`, `Volume vs Normal`, `Driven by Top 3`), and `See full breakdown →` link.

### Screen 2: `InvestigationPage.tsx` (`/investigations/:slug`) — *Investigate*
* **6-Section Vertical Layout (Plain English First, Math in Methodology):**
  1. **Headline & Quick Take:** Simple verdict headline, structure/confidence badges, `Copy Shareable Brief` button.
  2. **What’s Going On?:** Grounded AI plain-English explanation written so a normal trader understands the story in 15 seconds + clear *"What to watch out for"* caveats.
  3. **Visual Proof (`EChartBox`):**
     * *Chart 1:* 30-day volume history vs. 7-day normal average line so spikes are obvious visually.
     * *Chart 2:* Who drove it (top tokens' share bar) OR Pool Trading Volume vs. Pool Liquidity + Buyers vs. Sellers split.
  4. **Which Tokens or Pools Drove This? (`EvidenceTable`):** Ranked table with `% Share of Move`, `24h Vol`, `7d Change`, `Pool Size`, `Buyers / Sellers`.
  5. **Onchain & News Check (`SolanaVerifyBox` + Catalyst strip):** Live Solana RPC check (`Verified on Solana`) + CoinGecko `/news`/`/insights` match (or honest *"No matching news found in last 24h"*).
  6. **How We Checked This & Limits (`MethodologyBox`):** Plain summary + exact formulas (`Z-score`, `VLR`, `HHI`), CoinGecko endpoints used, sample size, and data gaps.

### Screen 3: `ReportPage.tsx` (`/reports/latest` & `/reports/:date`) — *Understand*
* **Layout:** Date selector, *"Solana Today in 30 Seconds"* backdrop strip, Solana Sectors chart (`EChartBox`), three clearly separated sections (**1. What the Numbers Show**, **2. What It Means**, **3. Things Still Unclear / To Watch**), and linked Investigation cards.

---

## 9. AI Explanation Layer (`src/server/clients/aiExplainer.ts`)

* **SDK:** Vercel AI SDK (`generateText` + `Output.object`) with `@ai-sdk/google` (`google(env.GEMINI_MODEL)` defaulting to `gemini-2.5-flash`).
* **Strict Input Rule:** Only pass serialized `DetectedSignal`, `SignalEvidence[]`, top contributors, and `methodology` metadata from PostgreSQL. Never pass unverified prompts or ask Gemini to invent metrics.
* **Zod Output Schema (Investigation):**
  ```ts
  z.object({
    whatHappened: z.string(),        // 2-3 short, everyday-language sentences citing stored metrics
    keyDrivers: z.array(z.string()), // 2-4 plain bullets naming specific tokens/pools
    significanceAssessment: z.string(), // Simple take: broad vs concentrated, sustained vs brief
    caveatsAndLimitations: z.array(z.string()), // What we still can't conclude from this data
  })
  ```
* **Plain-English & Anti-Slop Style Rules (Enforced in System Prompt):**
  * Write at an 8th-grade reading level for busy Solana traders and researchers — short sentences, everyday words (`"trading jumped"`, `"only 2 tokens drove most of it"`, `"pool is relatively small for this volume"`), zero quant jargon (`avoid "standard deviation", "dispersion", "HHI", "turnover ratio"` in the main summary).
  * Forbidden hype clichés: *"rocket"*, *"moon"*, *"bullish explosion"*, *"in the ever-evolving"*, *"game-changing"*, *"guaranteed"*, *"financial advice"*, *"investors should"*.
  * Every numerical figure in prose must match an input metric verbatim.
  * Never claim causation (say *"happened alongside"* or *"accompanied by"*, never *"caused by whale manipulation"*).
  * If `GEMINI_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY` is missing or fails, fall back cleanly to a deterministic plain-English template built from `SignalEvidence` so the pipeline never crashes.

---

## 10. Code Writing Standards & Build Discipline

1. **Strict TypeScript:** `strict: true`, zero `any`, validate external inputs/env/AI outputs with `zod`.
2. **Null-Safe Financial Math:** Guard every division and aggregation against `null`, `undefined`, `NaN`, and `0`. Track sample sizes and coverage counts explicitly.
3. **DRY & Small Modules:** Shared types/schemas live in `src/shared/`. Extract shared statistical helpers (`mean`, `stdDev`, `zScore`, `hhi`) into `src/server/detectors/stats.ts`.
4. **No Fabricated Data:** Never seed mock signals or fake historical charts as real market output.
5. **Incremental Build Order (After User Approval of `AGENT.md`):**
   * **Step 1:** Clean up leftover Next.js config (`next.config.ts`, `postcss.config.mjs`), write `package.json`, `vite.config.ts`, `tsconfig*.json`, `.env.example`, Drizzle schema, and Express `/api/health`. Run `pnpm install` & `pnpm typecheck`.
   * **Step 2:** CoinGecko SDK client + Topic A ingestion (`pnpm ingest --backfill`) verified against live Postgres & real CoinGecko Analyst responses.
   * **Step 3:** Deterministic detectors (`pnpm analyze`) + Vercel AI SDK grounded explainer + `pnpm report`.
   * **Step 4:** Vite + React + Tailwind v4 + ECharts frontend (Feed → Investigation → Daily Report) + Solana RPC verification.
   * **Step 5:** End-to-end verification (`pnpm typecheck`, `pnpm build`, live smoke test), `README.md`, CoinGecko/Solana attribution docs, and demo prep.
