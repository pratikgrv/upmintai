import type {
  FeedResponse,
  InvestigationDetail,
  ReportDetail,
  SolanaVerifyResponse,
  TrackRecordResponse,
} from "../../shared/types";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(
      (body as { error?: string }).error || `Request failed (${res.status})`,
    );
  }
  return (await res.json()) as T;
}

export function fetchFeed(params?: {
  detector?: string;
  quality?: string;
}): Promise<FeedResponse> {
  const qs = new URLSearchParams({ topic: "market_movements" });
  if (params?.detector) qs.set("detector", params.detector);
  if (params?.quality) qs.set("quality", params.quality);
  return fetchJson<FeedResponse>(`/api/feed?${qs.toString()}`);
}

export function fetchInvestigation(slug: string): Promise<InvestigationDetail> {
  return fetchJson<InvestigationDetail>(
    `/api/investigations/${encodeURIComponent(slug)}`,
  );
}

export function fetchReport(date?: string): Promise<ReportDetail> {
  const path = date ? `/api/reports/${encodeURIComponent(date)}` : "/api/reports/latest";
  return fetchJson<ReportDetail>(path);
}

export function fetchTrackRecord(): Promise<TrackRecordResponse> {
  return fetchJson<TrackRecordResponse>("/api/track-record");
}

export function verifySolanaOnchain(
  address: string,
  kind: "mint" | "pool",
): Promise<SolanaVerifyResponse> {
  return fetchJson<SolanaVerifyResponse>(
    `/api/solana/verify/${encodeURIComponent(address)}?kind=${kind}`,
  );
}

export function formatUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${Math.round(n / 1_000)}K`;
  return `$${n.toFixed(0)}`;
}

export function formatTimeAgo(iso: string | null): string {
  if (!iso) return "Not synced yet";
  const diffMin = Math.max(
    0,
    Math.round((Date.now() - new Date(iso).getTime()) / 60000),
  );
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.round(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}
