import { useEffect, useState } from "react";
import type { OutcomeVerdict, TrackRecordResponse } from "../../shared/types";
import { fetchTrackRecord, formatTimeAgo } from "../lib/api";

interface TrackRecordPageProps {
  onOpenInvestigation: (slug: string) => void;
}

const VERDICT_STYLE: Record<OutcomeVerdict, string> = {
  confirmed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  mixed: "bg-amber-50 text-amber-700 border-amber-200",
  invalidated: "bg-rose-50 text-rose-700 border-rose-200",
};

function fmtSigned(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
}

export function TrackRecordPage({ onOpenInvestigation }: TrackRecordPageProps) {
  const [data, setData] = useState<TrackRecordResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchTrackRecord()
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load track record",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-stone-500">
        Loading signal track record…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
        {error ?? "Unable to load track record."}
      </div>
    );
  }

  const { summary, byDetector, items } = data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-stone-900">
          Insight → Outcome Track Record
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Every triggered signal records a testable hypothesis at T₀ and is
          graded automatically against time-aligned snapshots at 1h, 6h, 24h,
          7d, and 30d—including misses.
        </p>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-xs text-stone-500">Confirmed Hit Rate</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">
            {summary.hitRatePct !== null ? `${summary.hitRatePct}%` : "—"}
          </div>
          <div className="mt-0.5 text-xs text-stone-500">
            {summary.confirmedCount} of {summary.totalGraded} graded
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-xs text-stone-500">Avg 24h vs SOL</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">
            {fmtSigned(summary.avgExcessReturn24hPct)}
          </div>
          <div className="mt-0.5 text-xs text-stone-500">Excess return</div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-xs text-stone-500">Avg 7d vs SOL</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">
            {fmtSigned(summary.avgExcessReturn7dPct)}
          </div>
          <div className="mt-0.5 text-xs text-stone-500">Excess return</div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="text-xs text-stone-500">Tracked Signals</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">
            {summary.totalSignals}
          </div>
          <div className="mt-0.5 text-xs text-stone-500">
            {summary.mixedCount} mixed · {summary.invalidatedCount} invalidated
          </div>
        </div>
      </div>

      {/* Breakdown by Detector */}
      <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-stone-200 text-sm font-medium text-stone-900">
          Performance by Signal Type
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-stone-50 text-xs text-stone-500 uppercase">
              <tr>
                <th className="px-4 py-2.5">Signal Type</th>
                <th className="px-4 py-2.5 text-right">Graded</th>
                <th className="px-4 py-2.5 text-right">Confirmed</th>
                <th className="px-4 py-2.5 text-right">Hit Rate</th>
                <th className="px-4 py-2.5 text-right">Avg 24h vs SOL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {byDetector.map((d) => (
                <tr key={d.detectorType}>
                  <td className="px-4 py-2.5 font-medium text-stone-900">
                    {d.plainLabel}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-stone-700">
                    {d.gradedCount}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-stone-700">
                    {d.confirmedCount}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums font-medium text-stone-900">
                    {d.hitRatePct !== null ? `${d.hitRatePct}%` : "—"}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-stone-700">
                    {fmtSigned(d.avgExcessReturn24hPct)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Signal Outcome Ledger */}
      <div className="space-y-3">
        <h2 className="text-sm font-medium text-stone-900">
          Signal Outcome Ledger ({items.length})
        </h2>
        {items.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white p-6 text-sm text-stone-500 text-center">
            No signals recorded yet. Run ingestion and analysis to start
            tracking outcomes.
          </div>
        ) : (
          items.map(({ signal, outcomes }) => (
            <div
              key={signal.id}
              className="rounded-xl border border-stone-200 bg-white p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 font-medium">
                    {signal.plainLabel}
                  </span>
                  <span className="text-stone-400">
                    Detected {formatTimeAgo(signal.detectedAt)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenInvestigation(signal.slug)}
                  className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer"
                >
                  Open dossier →
                </button>
              </div>

              <div className="font-medium text-stone-900">{signal.title}</div>

              {signal.hypothesisText && (
                <p className="text-xs text-stone-600">
                  <span className="font-medium text-stone-700">Hypothesis:</span>{" "}
                  {signal.hypothesisText}
                </p>
              )}

              {outcomes.length > 0 ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {outcomes.map((o) => (
                    <div
                      key={o.window}
                      className={`px-2.5 py-1 rounded-lg border text-xs ${VERDICT_STYLE[o.verdict]}`}
                    >
                      <span className="font-semibold uppercase">{o.window}</span>
                      {" · "}
                      <span className="capitalize">{o.verdict}</span>
                      {o.excessReturnPct !== null && (
                        <span> ({fmtSigned(o.excessReturnPct)} vs SOL)</span>
                      )}
                      {o.liquidityRetentionPct !== null && (
                        <span> · {o.liquidityRetentionPct.toFixed(0)}% liq</span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-stone-400">
                  Awaiting first 1h checkpoint…
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
