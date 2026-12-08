import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, Copy, ExternalLink, ShieldCheck } from "lucide-react";
import type {
  InvestigationDetail,
  SolanaVerifyResponse,
} from "../../shared/types";
import {
  fetchInvestigation,
  formatTimeAgo,
  formatUsd,
  verifySolanaOnchain,
} from "../lib/api";
import { EChartBox } from "../components/EChartBox";

interface InvestigationPageProps {
  slug: string;
  onBack: () => void;
}

export function InvestigationPage({ slug, onBack }: InvestigationPageProps) {
  const [detail, setDetail] = useState<InvestigationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [rpcResult, setRpcResult] = useState<SolanaVerifyResponse | null>(null);
  const [rpcLoading, setRpcLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchInvestigation(slug)
      .then((res) => {
        if (!active) return;
        setDetail(res);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load investigation",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const baselineChartOption = useMemo(() => {
    if (!detail) return {};
    const { dates, volumes, rolling7dMean } = detail.historicalSeries;
    return {
      tooltip: { trigger: "axis" },
      grid: { left: 56, right: 16, top: 20, bottom: 28 },
      xAxis: {
        type: "category",
        data: dates,
        axisLabel: { fontSize: 11, color: "#78716c" },
      },
      yAxis: {
        type: "value",
        axisLabel: {
          fontSize: 11,
          color: "#78716c",
          formatter: (v: number) => formatUsd(v),
        },
        splitLine: { lineStyle: { color: "#f5f5f4" } },
      },
      series: [
        {
          name: detail.historicalSeries.unitLabel,
          type: "bar",
          data: volumes.map((v, idx) => ({
            value: v,
            itemStyle: {
              color: idx === volumes.length - 1 ? "#059669" : "#d6d3d1",
              borderRadius: [3, 3, 0, 0],
            },
          })),
          markLine:
            rolling7dMean != null
              ? {
                  symbol: "none",
                  label: { formatter: "7d Normal Avg", fontSize: 11 },
                  lineStyle: { color: "#57534e", type: "dashed" },
                  data: [{ yAxis: rolling7dMean }],
                }
              : undefined,
        },
      ],
    };
  }, [detail]);

  const driversChartOption = useMemo(() => {
    if (!detail || detail.contributors.length === 0) return {};
    const top = detail.contributors.slice(0, 6).reverse();
    return {
      tooltip: { trigger: "axis" },
      grid: { left: 110, right: 24, top: 12, bottom: 24 },
      xAxis: {
        type: "value",
        axisLabel: {
          fontSize: 11,
          color: "#78716c",
          formatter: (v: number) => `${v}%`,
        },
        splitLine: { lineStyle: { color: "#f5f5f4" } },
      },
      yAxis: {
        type: "category",
        data: top.map((c) => c.symbol?.toUpperCase() || c.name),
        axisLabel: { fontSize: 11, color: "#44403c" },
      },
      series: [
        {
          name: "Share of Volume",
          type: "bar",
          data: top.map((c) => Number(c.sharePct.toFixed(1))),
          itemStyle: { color: "#059669", borderRadius: [0, 4, 4, 0] },
        },
      ],
    };
  }, [detail]);

  const handleCopy = async () => {
    if (!detail) return;
    const text = `${detail.signal.title}\n\n${detail.aiExplanation.whatHappened}\n\nSource: upmintai (CoinGecko Analyst API)`;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleVerifyRpc = async () => {
    if (!detail?.solanaAddressToVerify) return;
    setRpcLoading(true);
    try {
      const res = await verifySolanaOnchain(
        detail.solanaAddressToVerify.address,
        detail.solanaAddressToVerify.kind,
      );
      setRpcResult(res);
    } finally {
      setRpcLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-stone-500">
        Loading investigation...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-stone-600 hover:text-stone-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to feed
        </button>
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-5 text-sm text-rose-800">
          {error ?? "Investigation not found"}
        </div>
      </div>
    );
  }

  const { signal, aiExplanation, contributors, enrichment, methodology } =
    detail;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> Back to What’s Moving
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-xs font-medium text-stone-700 hover:border-stone-400 cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600" /> Copied Brief
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" /> Copy Shareable Brief
            </>
          )}
        </button>
      </div>

      {/* 1. Verdict Header */}
      <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
            {signal.plainLabel.toUpperCase()}
          </span>
          <span className="px-2.5 py-0.5 rounded-md bg-stone-100 border border-stone-200 text-stone-700 font-medium">
            {signal.plainQualityTag}
          </span>
          <span className="text-stone-500">
            Spotted {formatTimeAgo(signal.detectedAt)} &bull;{" "}
            {signal.detectionWindow}
          </span>
        </div>
        <h1 className="text-2xl font-semibold text-stone-900 leading-tight">
          {signal.title}
        </h1>
        <div className="flex flex-wrap gap-6 pt-2 text-sm">
          {signal.receiptMetrics.map((m) => (
            <div key={m.label}>
              <span className="text-stone-500">{m.label}: </span>
              <strong className="text-stone-900 tabular-nums">{m.value}</strong>
            </div>
          ))}
        </div>
      </section>

      {/* 2. What's Going On (Plain English AI Summary) */}
      <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-stone-900">
          What’s Going On?
        </h2>
        <p className="text-sm text-stone-700 leading-relaxed">
          {aiExplanation.whatHappened}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div className="bg-stone-50 border border-stone-200 rounded-lg p-4 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              Key Drivers
            </div>
            <ul className="space-y-1.5 text-sm text-stone-700">
              {aiExplanation.keyDrivers.map((d, i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-emerald-700 font-bold">&bull;</span>
                  <span>{d}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-stone-50 border border-stone-200 rounded-lg p-4 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
              What to Watch Out For
            </div>
            <p className="text-sm text-stone-700">
              {aiExplanation.significanceAssessment}
            </p>
            <ul className="space-y-1 text-xs text-stone-600 pt-1">
              {aiExplanation.caveatsAndLimitations.map((c, i) => (
                <li key={i}>&bull; {c}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* 2b. Hypothesis & Live Outcome Tracker */}
      {(detail.hypothesisText || detail.outcomes.length > 0) && (
        <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-stone-900">
              Testable Hypothesis &amp; Outcome Tracking
            </h3>
            {detail.compositeTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {detail.compositeTags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>
          {detail.hypothesisText && (
            <p className="text-sm text-stone-700 leading-relaxed">
              {detail.hypothesisText}
            </p>
          )}
          {detail.outcomes.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              {detail.outcomes.map((o) => (
                <div
                  key={o.window}
                  className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold uppercase text-stone-700">
                      {o.window} Checkpoint
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-medium capitalize ${
                        o.verdict === "confirmed"
                          ? "bg-emerald-100 text-emerald-800"
                          : o.verdict === "invalidated"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {o.verdict}
                    </span>
                  </div>
                  {o.excessReturnPct !== null && (
                    <div className="text-stone-700 tabular-nums">
                      vs SOL: {o.excessReturnPct >= 0 ? "+" : ""}
                      {o.excessReturnPct.toFixed(1)}%
                    </div>
                  )}
                  {o.liquidityRetentionPct !== null && (
                    <div className="text-stone-700 tabular-nums">
                      Liquidity retained: {o.liquidityRetentionPct.toFixed(0)}%
                    </div>
                  )}
                  {o.notes && <div className="text-stone-500">{o.notes}</div>}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-stone-500">
              Checkpoint grading begins 1 hour after initial detection (T₀).
            </p>
          )}
        </section>
      )}

      {/* 3. Visual Proof (ECharts) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-2">
          <h3 className="text-sm font-semibold text-stone-900">
            History vs. Today ({detail.historicalSeries.unitLabel})
          </h3>
          <p className="text-xs text-stone-500">
            Green bar is today; dashed line shows the 7-day normal average.
          </p>
          <EChartBox option={baselineChartOption} height={240} />
        </div>

        {contributors.length > 0 && (
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold text-stone-900">
              Who Drove This Move (% Share)
            </h3>
            <p className="text-xs text-stone-500">
              Shows whether activity was spread out or concentrated in 1–2
              names.
            </p>
            <EChartBox option={driversChartOption} height={240} />
          </div>
        )}
      </section>

      {/* 4. Contributors Table */}
      {contributors.length > 0 && (
        <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-stone-900">
            Contributing Tokens / Pools
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-stone-200 text-xs text-stone-500">
                  <th className="py-2 pr-4 font-medium">Name</th>
                  <th className="py-2 px-3 font-medium">24h Volume</th>
                  <th className="py-2 px-3 font-medium">Share</th>
                  <th className="py-2 px-3 font-medium">Pool Size</th>
                  <th className="py-2 pl-3 font-medium">Buyers / Sellers</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {contributors.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-4 font-medium text-stone-900">
                      {c.name}{" "}
                      {c.symbol && (
                        <span className="text-xs text-stone-500 uppercase">
                          ({c.symbol})
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">
                      {formatUsd(c.volume24hUsd)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">
                      {c.sharePct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 tabular-nums">
                      {formatUsd(c.liquidityUsd)}
                    </td>
                    <td className="py-2.5 pl-3 tabular-nums text-xs text-stone-600">
                      {c.buyers24h != null && c.sellers24h != null
                        ? `${c.buyers24h} / ${c.sellers24h}`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 5. Smart-Money & LP Forensics */}
      {(enrichment.topTradersSummary || enrichment.lpEventsSummary) && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {enrichment.topTradersSummary && (
            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-stone-900">
                  Top Profitable Traders (Smart Money)
                </h3>
                {enrichment.topTradersSummary.available && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-700">
                    {enrichment.topTradersSummary.stillHoldingCount} holding /{" "}
                    {enrichment.topTradersSummary.exitedCount} exited
                  </span>
                )}
              </div>
              {enrichment.topTradersSummary.available ? (
                <div className="space-y-2">
                  <p className="text-xs text-stone-600">
                    Top {enrichment.topTradersSummary.traderCount} traders
                    realized{" "}
                    <strong className="text-stone-900">
                      {formatUsd(
                        enrichment.topTradersSummary.totalRealizedPnlUsd,
                      )}
                    </strong>{" "}
                    combined on this token.
                  </p>
                  <div className="divide-y divide-stone-100 text-xs">
                    {enrichment.topTradersSummary.traders.map((t) => (
                      <div
                        key={t.address}
                        className="py-1.5 flex items-center justify-between gap-2"
                      >
                        <a
                          href={t.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-stone-700 hover:text-emerald-700 truncate max-w-[150px]"
                        >
                          {t.label || `${t.address.slice(0, 6)}...${t.address.slice(-4)}`}
                        </a>
                        <div className="flex items-center gap-3 tabular-nums">
                          <span className="text-emerald-700 font-medium">
                            PnL {formatUsd(t.realizedPnlUsd)}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded ${
                              t.stillHolding
                                ? "bg-emerald-50 text-emerald-800"
                                : "bg-stone-100 text-stone-500"
                            }`}
                          >
                            {t.stillHolding ? "Holding" : "Exited"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-stone-500">
                  {enrichment.topTradersSummary.note}
                </p>
              )}
            </div>
          )}

          {enrichment.lpEventsSummary && (
            <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-stone-900">
                Pool Liquidity Adds / Removals (24h)
              </h3>
              {enrichment.lpEventsSummary.supported ? (
                <div className="space-y-2 text-xs text-stone-600">
                  <div className="flex gap-6">
                    <div>
                      Adds:{" "}
                      <strong className="text-emerald-700">
                        {enrichment.lpEventsSummary.addCount24h}
                      </strong>
                    </div>
                    <div>
                      Removals:{" "}
                      <strong className="text-rose-700">
                        {enrichment.lpEventsSummary.removeCount24h}
                      </strong>
                    </div>
                    <div>
                      Net LP Flow:{" "}
                      <strong className="text-stone-900">
                        {enrichment.lpEventsSummary.netUsd24h != null
                          ? `${enrichment.lpEventsSummary.netUsd24h >= 0 ? "+" : "-"}${formatUsd(Math.abs(enrichment.lpEventsSummary.netUsd24h))}`
                          : "—"}
                      </strong>
                    </div>
                  </div>
                  <p className="text-stone-500">
                    Direct add/remove liquidity events on{" "}
                    {enrichment.lpEventsSummary.dexName}.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-stone-500">
                  Direct LP event history is supported by CoinGecko on PumpSwap
                  and Meteora DAMM v2 pools.
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* 6. Live Solana Onchain Check & CoinGecko News */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-stone-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              Live Solana Blockchain Check
            </h3>
            {detail.solanaAddressToVerify && (
              <button
                type="button"
                onClick={handleVerifyRpc}
                disabled={rpcLoading}
                className="px-3 py-1 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 disabled:opacity-50 cursor-pointer"
              >
                {rpcLoading ? "Checking..." : "Verify Live on Solana"}
              </button>
            )}
          </div>
          {detail.solanaAddressToVerify ? (
            <div className="text-xs text-stone-600 space-y-1.5">
              <div>
                Target ({detail.solanaAddressToVerify.kind}):{" "}
                <code className="bg-stone-100 px-1.5 py-0.5 rounded break-all">
                  {detail.solanaAddressToVerify.address}
                </code>
              </div>
              {rpcResult && (
                <div className="mt-2 p-3 rounded-lg bg-stone-50 border border-stone-200 space-y-1">
                  <div className="font-medium text-stone-900">
                    {rpcResult.existsOnchain
                      ? "Confirmed live on Solana Mainnet"
                      : "Not found on Solana RPC"}
                  </div>
                  {rpcResult.supplyFormatted && (
                    <div>
                      Onchain Supply: {rpcResult.supplyFormatted} (decimals:{" "}
                      {rpcResult.decimals})
                    </div>
                  )}
                  {rpcResult.ownerProgram && (
                    <div className="break-all">
                      Program: {rpcResult.ownerProgram}
                    </div>
                  )}
                  {rpcResult.error && (
                    <div className="text-rose-700">{rpcResult.error}</div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-stone-500">
              No single Solana mint or pool address attached to this sector
              signal.
            </p>
          )}
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-stone-900">
            CoinGecko News Check
          </h3>
          {enrichment.newsItems.length > 0 ? (
            <ul className="space-y-2 text-xs">
              {enrichment.newsItems.map((n, i) => (
                <li key={i} className="flex items-start justify-between gap-2">
                  <a
                    href={n.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-stone-800 hover:text-emerald-700 font-medium inline-flex items-center gap-1"
                  >
                    {n.title}
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-stone-500">
              No matching CoinGecko news headline was found for this asset in
              the last 24h.
            </p>
          )}
        </div>
      </section>

      {/* 6. Methodology & Limitations */}
      <section className="bg-stone-100 border border-stone-200 rounded-xl p-5 space-y-2">
        <h3 className="text-sm font-semibold text-stone-900">
          How We Checked This &amp; Data Limits
        </h3>
        <p className="text-sm text-stone-700">{methodology.formulaSummary}</p>
        <p className="text-xs text-stone-600 font-mono">
          {methodology.technicalDetails}
        </p>
        <div className="text-xs text-stone-600 pt-1">
          <strong>CoinGecko Endpoints:</strong>{" "}
          {methodology.endpointsUsed.join(", ")} &bull;{" "}
          <strong>Sample Size:</strong> {methodology.sampleSize}
        </div>
        <ul className="text-xs text-stone-600 space-y-1 pt-1">
          {methodology.limitations.map((l, i) => (
            <li key={i}>&bull; {l}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
