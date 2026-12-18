"use client";

import { inkOn, sequentialColor } from "@/lib/categoryColors";
import { formatMoney, formatMonth } from "@/lib/format";
import { monthBounds } from "@/lib/period";
import Link from "next/link";
import { ChartCard } from "./ChartCard";

interface Props {
  title: string;
  subtitle?: string;
  months: string[];
  /** category → month → spending */
  values: Map<string, Map<string, number>>;
  partial: Set<string>;
  hrefFor: (category: string, month: string) => string;
}

/**
 * Category × month grid in one sequential blue: darker = more. It's a table, so every value is
 * readable without hovering (screen readers get the amount in each cell).
 */
export default function CategoryHeatmap({ title, subtitle, months, values, partial, hrefFor }: Props) {
  const categories = [...values.entries()]
    .map(([c, byMonth]) => ({ c, byMonth, total: months.reduce((s, m) => s + (byMonth.get(m) ?? 0), 0) }))
    .filter((r) => r.total > 0.5)
    .sort((a, b) => b.total - a.total);
  // Scale per category row would hide differences between categories; one scale for the grid,
  // capped at the 95th percentile so one huge month doesn't wash everything else out.
  const all = categories.flatMap((r) => months.map((m) => r.byMonth.get(m) ?? 0)).filter((v) => v > 0).sort((a, b) => a - b);
  const max = all.length ? all[Math.min(all.length - 1, Math.floor(all.length * 0.95))] : 0;
  const yearStarts = new Set(months.filter((m, i) => i === 0 || m.endsWith("-01")));

  if (categories.length === 0) {
    return (
      <ChartCard title={title} subtitle={subtitle}>
        <p className="py-8 text-center text-sm text-gray-600">No spending in these months.</p>
      </ChartCard>
    );
  }

  return (
    <ChartCard title={title} subtitle={subtitle}>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0.5 text-xs">
          <caption className="sr-only">Spending by category and month; darker cells are larger amounts.</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-white pr-2 text-left font-medium text-gray-700">
                Category
              </th>
              {months.map((m) => (
                <th key={m} scope="col" className="min-w-9 px-0.5 text-center font-normal text-gray-600" title={formatMonth(m)}>
                  <span className="block">{formatMonth(m, true).slice(0, 1)}</span>
                  {yearStarts.has(m) && <span className="block font-medium text-gray-800">{m.slice(2, 4)}</span>}
                  {partial.has(m) && <span className="sr-only"> (in progress)</span>}
                  {partial.has(m) && (
                    <span aria-hidden className="block text-gray-600">
                      *
                    </span>
                  )}
                </th>
              ))}
              <th scope="col" className="pl-2 text-right font-medium text-gray-700">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {categories.map(({ c, byMonth, total }) => (
              <tr key={c}>
                <th scope="row" className="sticky left-0 z-10 max-w-40 truncate bg-white pr-2 text-left font-normal text-gray-800">
                  {c}
                </th>
                {months.map((m) => {
                  const v = byMonth.get(m) ?? 0;
                  const fill = sequentialColor(v, max);
                  return (
                    <td key={m} className="p-0">
                      <Link
                        href={hrefFor(c, m)}
                        title={`${c}, ${formatMonth(m)}${partial.has(m) ? " (in progress)" : ""}: ${formatMoney(v)}`}
                        className="block h-6 rounded-sm outline-offset-1 hover:outline-2 hover:outline-gray-900 focus:outline-2 focus:outline-blue-600"
                        style={{ background: fill, color: inkOn(fill), opacity: partial.has(m) ? 0.6 : 1 }}
                      >
                        <span className="sr-only">{`${formatMonth(m)}: ${formatMoney(v)}`}</span>
                      </Link>
                    </td>
                  );
                })}
                <td className="pl-2 text-right font-medium whitespace-nowrap text-gray-900 tabular-nums">{formatMoney(total, { compact: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-gray-600">
        <span>Less</span>
        {[0.05, 0.25, 0.5, 0.75, 1].map((t) => (
          <span key={t} aria-hidden className="h-3 w-6 rounded-sm" style={{ background: sequentialColor(t * max, max) }} />
        ))}
        <span>More (up to {formatMoney(max, { compact: true })} a month)</span>
        {months.some((m) => partial.has(m)) && <span className="ml-3">* still coming in</span>}
        <span className="ml-auto">Click a cell for its transactions</span>
      </div>
    </ChartCard>
  );
}

export function heatmapHref(category: string, month: string): string {
  const { from, to } = monthBounds(month);
  return `/expenses?category=${encodeURIComponent(category)}&date_from=${from}&date_to=${to}`;
}
