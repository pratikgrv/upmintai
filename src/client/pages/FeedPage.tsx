import { useEffect, useMemo, useState } from "react";
import type { FeedResponse } from "../../shared/types";
import { fetchFeed, formatUsd } from "../lib/api";
import { EChartBox } from "../components/EChartBox";
import { SignalCard } from "../components/SignalCard";

interface FeedPageProps {
  onOpenInvestigation: (slug: string) => void;
  onSyncUpdate?: (iso: string | null) => void;
}

const DETECTOR_FILTERS = [
  { id: "", label: "All Moves" },
  { id: "category_momentum", label: "Sectors Heating Up" },
  { id: "volume_anomaly", label: "Unusual Volume" },
  { id: "liquidity_stress", label: "Heavy Trading, Thin Pool" },
];

export function FeedPage({ onOpenInvestigation, onSyncUpdate }: FeedPageProps) {
  const [data, setData] = useState<FeedResponse | null>(null);
  const [detector, setDetector] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchFeed(detector ? { detector } : undefined)
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
        onSyncUpdate?.(res.ecosystemOverview.lastSyncedAt);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load feed");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [detector, onSyncUpdate]);

  const ov = data?.ecosystemOverview;

  const sectorPaceOption = useMemo(() => {
    if (!data || data.sectors.length === 0) return {};
    const cats = [...data.sectors].reverse();
    return {
      tooltip: { trigger: "axis" },
      grid: { left: 108, right: 20, top: 12, bottom: 24 },
      xAxis: {
        type: "value",
        axisLabel: {
          fontSize: 11,
          color: "#78716c",
          formatter: (v: number) => `${v}×`,
        },
        splitLine: { lineStyle: { color: "#f5f5f4" } },
      },
      yAxis: {
        type: "category",
        data: cats.map((c) => c.categoryName),
        axisLabel: { fontSize: 11, color: "#44403c" },
      },
      series: [
        {
          name: "Today vs 7d Normal",
          type: "bar",
          data: cats.map((c) => {
            const val = c.volumeRatioVs7d ?? 0;
            return {
              value: Number(val.toFixed(2)),
              itemStyle: {
                color: val >= 1.5 ? "#059669" : "#a8a29e",
                borderRadius: [0, 4, 4, 0],
              },
            };
          }),
          markLine: {
            symbol: "none",
            label: { formatter: "1.0× Normal", fontSize: 10 },
            lineStyle: { color: "#57534e", type: "dashed" },
            data: [{ xAxis: 1 }],
          },
        },
      ],
    };
  }, [data]);

  const sectorConcentrationOption = useMemo(() => {
    if (!data || data.sectors.length === 0) return {};
    const cats = [...data.sectors].reverse();
    return {
      tooltip: { trigger: "axis" },
      grid: { left: 108, right: 20, top: 12, bottom: 24 },
      xAxis: {
        type: "value",
        max: 100,
        axisLabel: {
          fontSize: 11,
          color: "#78716c",
          formatter: (v: number) => `${v}%`,
        },
        splitLine: { lineStyle: { color: "#f5f5f4" } },
      },
      yAxis: {
        type: "category",
        data: cats.map((c) => c.categoryName),
        axisLabel: { fontSize: 11, color: "#44403c" },
      },
      series: [
        {
          name: "Top-3 Tokens Share",
          type: "bar",
          data: cats.map((c) => {
            const pct = Math.round((c.top3VolumeShare ?? 0) * 100);
            return {
              value: pct,
              itemStyle: {
                color: pct >= 75 ? "#d97706" : "#059669",
                borderRadius: [0, 4, 4, 0],
              },
            };
          }),
          markLine: {
            symbol: "none",
            label: { formatter: "75% Concentrated", fontSize: 10 },
            lineStyle: { color: "#d97706", type: "dashed" },
            data: [{ xAxis: 75 }],
          },
        },
      ],
    };
  }, [data]);

  return (
    <div className="space-y-6">
      {/* 1. Ecosystem Context Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <div className="text-xs text-stone-500">SOL Price (24h)</div>
          <div className="text-xl font-semibold tabular-nums mt-1">
            {ov?.solPriceUsd != null ? `$${ov.solPriceUsd.toFixed(2)}` : "—"}{" "}
            {ov?.solChange24h != null && (
              <span
                className={`text-sm font-medium ${
                  ov.solChange24h >= 0 ? "text-emerald-700" : "text-rose-700"
                }`}
              >
                {ov.solChange24h >= 0 ? "+" : ""}
                {ov.solChange24h.toFixed(1)}%
              </span>
            )}
          </div>
          <div className="text-xs text-stone-500 mt-1">
            Benchmark for the whole chain
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <div className="text-xs text-stone-500">Notable Moves Spotted</div>
          <div className="text-xl font-semibold tabular-nums mt-1">
            {ov ? `${ov.activeSignalsCount} Today` : "—"}
          </div>
          <div className="text-xs text-stone-500 mt-1">
            {ov
              ? `${ov.signalBreakdown.sector} Sectors · ${ov.signalBreakdown.token} Tokens · ${ov.signalBreakdown.pool} Pools`
              : "Waiting for analysis"}
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <div className="text-xs text-stone-500">Hottest Solana Sector</div>
          <div className="text-lg font-semibold mt-1 truncate">
            {ov?.topCategory?.name ?? "—"}
          </div>
          <div className="text-xs text-stone-500 mt-1">
            {ov?.topCategory?.ratioVs7d != null
              ? `${ov.topCategory.ratioVs7d.toFixed(1)}× vs usual week`
              : "Run ingest & analyze to populate"}
          </div>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-4">
          <div className="text-xs text-stone-500">What We’re Watching</div>
          <div className="text-lg font-semibold tabular-nums mt-1">
            {ov
              ? `${ov.trackedTokensCount} Tokens · ${ov.trackedPoolsCount} Pools`
              : "—"}
          </div>
          <div className="text-xs text-stone-500 mt-1">
            {ov
              ? `30d baseline · ${ov.snapshotCoverageHours}h pool snapshots`
              : "PostgreSQL + CoinGecko"}
          </div>
        </div>
      </section>

      {/* 2. Visual Solana Sector Overview (Charts) */}
      {data && data.sectors.length > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1.5">
            <h2 className="text-sm font-semibold text-stone-900">
              Solana Sectors: Today vs. 7-Day Normal
            </h2>
            <p className="text-xs text-stone-500">
              Green bars show sectors trading at least 1.5&times; busier than
              their 7-day average.
            </p>
            <EChartBox option={sectorPaceOption} height={210} />
          </div>

          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-1.5">
            <h2 className="text-sm font-semibold text-stone-900">
              Are Moves Broad or Driven by 1–3 Tokens?
            </h2>
            <p className="text-xs text-stone-500">
              Amber bars (&ge;75%) mean a few tokens dominate that sector’s
              volume today.
            </p>
            <EChartBox option={sectorConcentrationOption} height={210} />
          </div>
        </section>
      )}

      {/* 3. Solana Sector Pulse Table */}
      {data && data.sectors.length > 0 && (
        <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-stone-900">
                Where Money Is Flowing on Solana Today
              </h2>
              <p className="text-xs text-stone-500">
                Each Solana sector compared to its usual 7-day trading activity.
              </p>
            </div>
            <span className="text-xs text-stone-500">
              Compared to 7-day normal
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-stone-200 text-xs text-stone-500">
                  <th className="py-2 pr-4 font-medium">Solana Sector</th>
                  <th className="py-2 px-3 font-medium">24h Trading</th>
                  <th className="py-2 px-3 font-medium">vs Usual Week</th>
                  <th className="py-2 px-3 font-medium">Top 3 Tokens Share</th>
                  <th className="py-2 pl-3 font-medium">What It Looks Like</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.sectors.map((s) => (
                  <tr key={s.categorySlug}>
                    <td className="py-2.5 pr-4 font-medium text-stone-900">
                      {s.categoryName}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">
                      {formatUsd(s.volume24hUsd)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums font-medium text-emerald-700">
                      {s.volumeRatioVs7d != null
                        ? `${s.volumeRatioVs7d.toFixed(1)}×`
                        : "—"}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">
                      {s.top3VolumeShare != null
                        ? `${Math.round(s.top3VolumeShare * 100)}%`
                        : "—"}
                    </td>
                    <td className="py-2.5 pl-3">
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-700">
                        {s.structureLabel}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 3. Topic & Signal Filter Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-lg bg-stone-900 text-white font-medium">
            Market Movements
          </span>
          <span className="px-3 py-1.5 rounded-lg bg-white border border-stone-200 text-stone-400">
            Smart Wallets (Phase 2)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {DETECTOR_FILTERS.map((f) => {
            const active = detector === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setDetector(f.id)}
                className={`px-3 py-1.5 rounded-lg border transition cursor-pointer ${
                  active
                    ? "bg-white border-stone-900 text-stone-900 font-medium"
                    : "bg-white border-stone-200 text-stone-600 hover:border-stone-400"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Signal Feed */}
      {loading && (
        <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-stone-500">
          Loading Solana market intelligence...
        </div>
      )}

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-5 text-sm text-rose-800">
          Could not load feed: {error}
        </div>
      )}

      {!loading && !error && data && data.signals.length === 0 && (
        <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-2">
          <div className="text-base font-semibold text-stone-900">
            No active market signals yet
          </div>
          <p className="text-sm text-stone-600 max-w-lg mx-auto">
            Run{" "}
            <code className="px-1.5 py-0.5 rounded bg-stone-100 text-xs">
              pnpm ingest --backfill
            </code>{" "}
            followed by{" "}
            <code className="px-1.5 py-0.5 rounded bg-stone-100 text-xs">
              pnpm analyze
            </code>{" "}
            to populate Solana baselines and detect real market movements.
          </p>
        </div>
      )}

      {!loading && !error && data && data.signals.length > 0 && (
        <section className="space-y-3.5">
          {data.signals.map((sig) => (
            <SignalCard
              key={sig.id}
              signal={sig}
              onOpen={onOpenInvestigation}
            />
          ))}
        </section>
      )}
    </div>
  );
}
