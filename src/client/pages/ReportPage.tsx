import { useEffect, useMemo, useState } from "react";
import type { ReportDetail } from "../../shared/types";
import { fetchReport, formatUsd } from "../lib/api";
import { EChartBox } from "../components/EChartBox";
import { SignalCard } from "../components/SignalCard";

interface ReportPageProps {
  date?: string;
  onOpenInvestigation: (slug: string) => void;
}

export function ReportPage({ date, onOpenInvestigation }: ReportPageProps) {
  const [report, setReport] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchReport(date)
      .then((res) => {
        if (!active) return;
        setReport(res);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load report");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [date]);

  const sectorChartOption = useMemo(() => {
    if (!report || report.categories.length === 0) return {};
    const cats = [...report.categories].reverse();
    return {
      tooltip: { trigger: "axis" },
      grid: { left: 115, right: 24, top: 12, bottom: 24 },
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
          name: "Today vs 7d Avg",
          type: "bar",
          data: cats.map((c) =>
            c.volumeRatioVs7d != null
              ? Number(c.volumeRatioVs7d.toFixed(2))
              : 0,
          ),
          itemStyle: { color: "#059669", borderRadius: [0, 4, 4, 0] },
        },
      ],
    };
  }, [report]);

  if (loading) {
    return (
      <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-stone-500">
        Loading daily Solana brief...
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-2">
        <div className="text-base font-semibold text-stone-900">
          No Daily Brief Generated Yet
        </div>
        <p className="text-sm text-stone-600">
          Run{" "}
          <code className="px-1.5 py-0.5 rounded bg-stone-100 text-xs">
            pnpm report
          </code>{" "}
          after ingesting and analyzing Solana data.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-3">
        <div className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
          Daily Solana Intelligence Brief &bull; {report.reportDate}
        </div>
        <h1 className="text-2xl font-semibold text-stone-900">
          {report.headline}
        </h1>
        <div className="flex flex-wrap gap-6 pt-1 text-xs text-stone-600">
          <div>
            SOL Price:{" "}
            <strong className="text-stone-900">
              {report.overallMetrics.solPriceUsd != null
                ? `$${report.overallMetrics.solPriceUsd.toFixed(2)}`
                : "—"}
            </strong>
          </div>
          <div>
            Global Crypto Cap:{" "}
            <strong className="text-stone-900">
              {formatUsd(report.macroBackdrop.globalMarketCapUsd)}
            </strong>
          </div>
          <div>
            Active Signals:{" "}
            <strong className="text-stone-900">
              {report.overallMetrics.activeSignalsCount}
            </strong>
          </div>
        </div>
      </section>

      {report.categories.length > 0 && (
        <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-2">
          <h2 className="text-sm font-semibold text-stone-900">
            Solana Sectors Today vs. 7-Day Normal
          </h2>
          <EChartBox option={sectorChartOption} height={220} />
        </section>
      )}

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {report.sections.map((sec) => (
          <div
            key={sec.sectionType}
            className="bg-white border border-stone-200 rounded-xl p-5 space-y-2"
          >
            <h3 className="text-sm font-semibold text-stone-900">
              {sec.title}
            </h3>
            <div className="text-sm text-stone-700 whitespace-pre-line leading-relaxed">
              {sec.bodyMarkdown}
            </div>
          </div>
        ))}
      </section>

      {report.trackRecordCheckIn &&
        report.trackRecordCheckIn.totalGraded > 0 && (
          <section className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-stone-900">
                Track Record Check-In (Recent Graded Calls)
              </h2>
              <div className="flex items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                  {report.trackRecordCheckIn.confirmedCount} Confirmed
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-medium">
                  {report.trackRecordCheckIn.mixedCount} Mixed
                </span>
                <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-medium">
                  {report.trackRecordCheckIn.invalidatedCount} Invalidated
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {report.trackRecordCheckIn.recentOutcomes.map((item, idx) => (
                <button
                  key={`${item.slug}-${item.window}-${idx}`}
                  type="button"
                  onClick={() => onOpenInvestigation(item.slug)}
                  className="text-left rounded-lg border border-stone-200 bg-stone-50 hover:border-stone-400 p-3 space-y-1 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-stone-500 font-medium">
                      {item.plainLabel} · {item.window.toUpperCase()}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full font-medium capitalize ${
                        item.verdict === "confirmed"
                          ? "bg-emerald-100 text-emerald-800"
                          : item.verdict === "invalidated"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {item.verdict}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-stone-900 line-clamp-1">
                    {item.title}
                  </div>
                  {item.excessReturnPct !== null && (
                    <div className="text-xs text-stone-600 tabular-nums">
                      {item.excessReturnPct >= 0 ? "+" : ""}
                      {item.excessReturnPct.toFixed(1)}% vs SOL
                    </div>
                  )}
                </button>
              ))}
            </div>
          </section>
        )}

      {report.linkedSignals.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-stone-900">
            Signals Referenced in Today’s Brief
          </h2>
          <div className="space-y-3">
            {report.linkedSignals.map((sig) => (
              <SignalCard
                key={sig.id}
                signal={sig}
                onOpen={onOpenInvestigation}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
