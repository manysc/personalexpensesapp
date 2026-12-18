"use client";

import { formatMoney, formatPercent } from "@/lib/format";
import Link from "next/link";
import { useState } from "react";
import { ChartCard } from "./ChartCard";

interface Props {
  title: string;
  subtitle?: string;
  current: Map<string, number>;
  /** Same categories over the comparison months; omitted when there's nothing to compare with. */
  previous?: Map<string, number>;
  /** The current side of the comparison (like-for-like months); defaults to `current`. */
  compareCurrent?: Map<string, number>;
  versus: string;
  /** Expenses page link for one category over the period. */
  hrefFor: (category: string) => string;
}

/**
 * Ranked bars: one series, one color. Each row says its share and how it moved vs the comparison
 * period (▲/▼ in text, not color alone). Click a row for its transactions.
 */
export default function CategoryMovers({ title, subtitle, current, previous, compareCurrent, versus, hrefFor }: Props) {
  const base = compareCurrent ?? current;
  const [showAll, setShowAll] = useState(false);
  const entries = [...current.entries()].filter(([, v]) => Math.abs(v) >= 0.5);
  const total = entries.reduce((s, [, v]) => s + Math.max(v, 0), 0);
  const max = Math.max(...entries.map(([, v]) => v), 1);
  const visible = showAll ? entries : entries.slice(0, 8);

  // Biggest movers by amount, for the one-line summary.
  const movers = previous
    ? entries
        .map(([c]) => ({ c, d: (base.get(c) ?? 0) - (previous.get(c) ?? 0) }))
        .filter((m) => Math.abs(m.d) >= 1)
        .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
        .slice(0, 2)
    : [];

  return (
    <ChartCard title={title} subtitle={subtitle}>
      {entries.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-600">No spending in this period.</p>
      ) : (
        <>
          {movers.length > 0 && (
            <p className="mb-3 text-sm text-gray-700">
              Biggest changes {versus}:{" "}
              {movers.map((m, i) => (
                <span key={m.c}>
                  {i > 0 && ", "}
                  <span className="font-medium text-gray-900">{m.c}</span> {m.d > 0 ? "▲" : "▼"} {formatMoney(Math.abs(m.d), { whole: true })}
                </span>
              ))}
            </p>
          )}
          <ul className="space-y-1.5">
            {visible.map(([category, value]) => {
              const prev = previous?.get(category);
              const now = base.get(category) ?? 0;
              const change = previous && prev != null && Math.abs(prev) >= 1 ? (now - prev) / Math.abs(prev) : null;
              return (
                <li key={category}>
                  <Link
                    href={hrefFor(category)}
                    className="group grid grid-cols-[minmax(7rem,10rem)_1fr_auto] items-center gap-3 rounded-sm px-1 py-1 hover:bg-gray-50 focus:outline-hidden focus:ring-2 focus:ring-blue-400"
                    title={`See ${category} transactions`}
                  >
                    <span className="truncate text-sm text-gray-800">{category}</span>
                    <span className="relative h-3 rounded-sm bg-gray-100" aria-hidden>
                      <span
                        className="absolute inset-y-0 left-0 rounded-r-sm bg-series-1 group-hover:opacity-80"
                        style={{ width: `${Math.max((Math.max(value, 0) / max) * 100, 1)}%` }}
                      />
                    </span>
                    <span className="flex items-baseline gap-2 text-right text-sm whitespace-nowrap tabular-nums">
                      <span className="font-semibold text-gray-900">{formatMoney(value, { whole: true })}</span>
                      <span className="w-10 text-xs text-gray-600">{total > 0 ? formatPercent(Math.max(value, 0) / total) : ""}</span>
                      <span className="w-16 text-xs text-gray-700">
                        {previous == null ? "" : change == null ? "new" : `${change > 0 ? "▲" : change < 0 ? "▼" : "→"} ${formatPercent(Math.abs(change))}`}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
            <span>
              Share of spending · change {versus}
              {previous == null && " (no earlier data to compare)"}
            </span>
            {entries.length > 8 && (
              <button type="button" onClick={() => setShowAll((v) => !v)} className="font-medium text-blue-700 hover:underline">
                {showAll ? "Show top 8" : `Show all ${entries.length}`}
              </button>
            )}
          </div>
        </>
      )}
    </ChartCard>
  );
}
