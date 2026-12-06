import { ArrowRight } from "lucide-react";
import type { FeedSignalItem } from "../../shared/types";
import { formatTimeAgo } from "../lib/api";

interface SignalCardProps {
  signal: FeedSignalItem;
  onOpen: (slug: string) => void;
}

export function SignalCard({ signal, onOpen }: SignalCardProps) {
  const bars = signal.sparkline7d.length > 0 ? signal.sparkline7d : [];
  const maxVal = bars.length > 0 ? Math.max(...bars, 1) : 1;

  return (
    <article
      onClick={() => onOpen(signal.slug)}
      className="bg-white border border-stone-200 rounded-xl p-5 space-y-3.5 hover:border-stone-400 transition cursor-pointer"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
            {signal.plainLabel.toUpperCase()}
          </span>
          <span className="px-2.5 py-0.5 rounded-md bg-stone-100 border border-stone-200 text-stone-700 font-medium">
            {signal.plainQualityTag}
          </span>
        </div>
        <span className="text-stone-500">
          {signal.detectionWindow} &bull; {formatTimeAgo(signal.detectedAt)}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 items-center">
        <div className="lg:col-span-3 space-y-1.5">
          <h3 className="text-base font-semibold text-stone-900 leading-snug">
            {signal.title}
          </h3>
          <p className="text-sm text-stone-600">{signal.summary}</p>
        </div>

        {bars.length >= 2 && (
          <div className="bg-stone-50 border border-stone-200 rounded-lg p-3">
            <div className="text-xs text-stone-500 mb-2">
              Last 7 Days vs Today
            </div>
            <div className="flex items-end gap-1.5 h-10">
              {bars.map((val, idx) => {
                const pct = Math.max(12, Math.round((val / maxVal) * 100));
                const isLast = idx === bars.length - 1;
                return (
                  <div
                    key={idx}
                    style={{ height: `${pct}%` }}
                    className={`flex-1 rounded-sm ${
                      isLast ? "bg-emerald-600" : "bg-stone-300"
                    }`}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-5 text-xs text-stone-600">
          {signal.receiptMetrics.map((m) => (
            <div key={m.label}>
              <span className="text-stone-500">{m.label}: </span>
              <strong className="text-stone-900 tabular-nums">{m.value}</strong>
            </div>
          ))}
        </div>
        <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700">
          See full breakdown <ArrowRight className="w-4 h-4" />
        </span>
      </div>
    </article>
  );
}
