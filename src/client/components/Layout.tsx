import type { ReactNode } from "react";
import { formatTimeAgo } from "../lib/api";

interface LayoutProps {
  activeTab: "feed" | "report" | "track-record";
  lastSyncedAt?: string | null;
  onNavigate: (to: string) => void;
  children: ReactNode;
}

export function Layout({
  activeTab,
  lastSyncedAt,
  onNavigate,
  children,
}: LayoutProps) {
  return (
    <div className="min-h-screen flex flex-col bg-stone-50 text-stone-900">
      <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigate("/")}
              className="text-left font-semibold text-base tracking-tight text-stone-900 cursor-pointer"
            >
              upmintai{" "}
              <span className="text-xs font-normal text-stone-500">
                Solana Intelligence
              </span>
            </button>
            <nav className="flex items-center gap-1.5 text-sm">
              <button
                type="button"
                onClick={() => onNavigate("/")}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  activeTab === "feed"
                    ? "bg-stone-900 text-white"
                    : "text-stone-600 hover:bg-stone-100"
                }`}
              >
                What’s Moving
              </button>
              <button
                type="button"
                onClick={() => onNavigate("/reports/latest")}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  activeTab === "report"
                    ? "bg-stone-900 text-white"
                    : "text-stone-600 hover:bg-stone-100"
                }`}
              >
                Today’s Brief
              </button>
              <button
                type="button"
                onClick={() => onNavigate("/track-record")}
                className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  activeTab === "track-record"
                    ? "bg-stone-900 text-white"
                    : "text-stone-600 hover:bg-stone-100"
                }`}
              >
                Track Record
              </button>
            </nav>
          </div>

          <div className="hidden sm:flex items-center gap-3 text-xs text-stone-500">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-stone-100 border border-stone-200">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Updated {formatTimeAgo(lastSyncedAt ?? null)}
            </span>
            <span>Powered by CoinGecko API</span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6">
        {children}
      </main>

      <footer className="border-t border-stone-200 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
          <span>
            Solana Market Intelligence Platform &bull; Deterministic analytics +
            grounded explanations (not financial advice).
          </span>
          <span>Data powered by CoinGecko Analyst API &amp; Solana RPC</span>
        </div>
      </footer>
    </div>
  );
}
