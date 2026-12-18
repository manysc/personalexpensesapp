"use client";

import { formatMoney, formatMonth } from "@/lib/format";
import type { CategoryKind, SummaryItem } from "@/types/expense";
import { ChartCard } from "./ChartCard";

interface Props {
  title: string;
  subtitle?: string;
  rows: SummaryItem[];
  months: string[];
  /** Columns to show (already filtered by the category chips). */
  categories: string[];
  kindOf: (c: string) => CategoryKind;
  partial: Set<string>;
}

/**
 * Months × categories for the selected period. Income columns show money received as positive
 * (green); Net = income − spending; transfers are shown but don't count toward Net.
 */
export default function MonthlySummaryTable({ title, subtitle, rows, months, categories, kindOf, partial }: Props) {
  const lookup = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (!lookup.has(r.month)) lookup.set(r.month, new Map());
    const m = lookup.get(r.month)!;
    m.set(r.category, (m.get(r.category) ?? 0) + r.total);
  }
  const shown = (cat: string, v: number) => (kindOf(cat) === "income" ? -v : v);
  const netOf = (month: string) =>
    categories.reduce((s, c) => {
      const v = lookup.get(month)?.get(c) ?? 0;
      const k = kindOf(c);
      return k === "transfer" ? s : s - v;
    }, 0);
  const monthsWithData = months.filter((m) => lookup.has(m));
  if (monthsWithData.length === 0) return null;

  return (
    <ChartCard title={title} subtitle={subtitle}>
      <div className="overflow-x-auto">
        <table className="min-w-full text-xs">
          <thead>
            <tr className="border-y border-gray-200 bg-gray-50">
              <th scope="col" className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-left font-semibold text-gray-700">
                Month
              </th>
              {categories.map((c) => (
                <th key={c} scope="col" className="px-3 py-2 text-right font-semibold whitespace-nowrap text-gray-700">
                  {c}
                  {kindOf(c) !== "expense" && <span className="block font-normal text-gray-600">{kindOf(c) === "income" ? "income" : "transfer"}</span>}
                </th>
              ))}
              <th scope="col" className="border-l border-gray-200 px-3 py-2 text-right font-semibold whitespace-nowrap text-gray-900">
                Net
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {monthsWithData.map((m) => {
              const net = netOf(m);
              return (
                <tr key={m} className="hover:bg-gray-50">
                  <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium whitespace-nowrap text-gray-800">
                    {formatMonth(m)}
                    {partial.has(m) && <span className="ml-1 font-normal text-gray-600">(in progress)</span>}
                  </th>
                  {categories.map((c) => {
                    const v = lookup.get(m)?.get(c);
                    const k = kindOf(c);
                    return (
                      <td
                        key={c}
                        className={`px-3 py-2 text-right whitespace-nowrap tabular-nums ${k === "income" ? "text-green-800" : k === "transfer" ? "text-gray-600" : "text-gray-800"}`}
                      >
                        {v !== undefined ? formatMoney(shown(c, v)) : ""}
                      </td>
                    );
                  })}
                  <td className={`border-l border-gray-200 px-3 py-2 text-right font-semibold whitespace-nowrap tabular-nums ${net >= 0 ? "text-green-800" : "text-red-700"}`}>
                    {formatMoney(net, { signed: true })}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-gray-300 bg-gray-50 font-semibold">
              <th scope="row" className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-left text-gray-800">
                Total
              </th>
              {categories.map((c) => {
                const v = monthsWithData.reduce((s, m) => s + (lookup.get(m)?.get(c) ?? 0), 0);
                return (
                  <td key={c} className={`px-3 py-2 text-right whitespace-nowrap tabular-nums ${kindOf(c) === "income" ? "text-green-800" : "text-gray-900"}`}>
                    {formatMoney(shown(c, v))}
                  </td>
                );
              })}
              {(() => {
                const total = monthsWithData.reduce((s, m) => s + netOf(m), 0);
                return (
                  <td className={`border-l border-gray-200 px-3 py-2 text-right whitespace-nowrap tabular-nums ${total >= 0 ? "text-green-800" : "text-red-700"}`}>
                    {formatMoney(total, { signed: true })}
                  </td>
                );
              })()}
            </tr>
          </tfoot>
        </table>
      </div>
    </ChartCard>
  );
}
