export function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
}

export function stdDev(values: number[]): number {
  if (values.length < 2) return 0;
  const avg = mean(values);
  const variance =
    values.reduce((acc, v) => acc + (v - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

export function zScore(observed: number, baseline: number[]): number {
  if (baseline.length < 2) return 0;
  const avg = mean(baseline);
  const sd = stdDev(baseline);
  const floor = Math.max(sd, avg * 0.15, 1);
  return (observed - avg) / floor;
}

export function computeHhi(values: number[]): number {
  const total = values.reduce((acc, v) => acc + Math.max(0, v), 0);
  if (total <= 0) return 0;
  return values.reduce((acc, v) => acc + (Math.max(0, v) / total) ** 2, 0);
}

export function formatUsd(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${Math.round(n / 1_000)}K`;
  return `$${n.toFixed(0)}`;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}
