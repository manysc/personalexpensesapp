"use client";

import type { Coverage } from "@/lib/dashboard";
import { formatMoney, formatPercent, monthName } from "@/lib/format";
import { addMonths } from "@/lib/period";
import type { CategoryKind, SummaryItem } from "@/types/expense";
import Link from "next/link";
import { ChartCard } from "./ChartCard";

interface Props {
  title: string;
  subtitle?: string;
  rows: SummaryItem[];
  kindOf: (c: string) => CategoryKind;
  coverage: Coverage;
  /** Label for the income line ("Income", "Rent and other income"). */
  incomeLabel: string;
  hrefFor: (category: string, year: string) => string;
}

function yearNote(year: string, months: string[]): string | null {
  if (months.length === 12) return null;
  if (months.length === 0) return "no data";
  const first = Number(months[0].slice(5, 7));
  const last = Number(months[months.length - 1].slice(5, 7));
  return first === last ? `${monthName(first)} only` : `${monthName(first)}–${monthName(last)}`;
}

/**
 * Categories × years, with a like-for-like change column for the latest year: the latest year's
 * complete months against the same months a year earlier.
 */
export default function YearSummaryTable({ title, subtitle, rows, kindOf, coverage, incomeLabel, hrefFor }: Props) {
  const years = coverage.years;
  if (years.length === 0) return null;
  const latest = years[years.length - 1];
  const monthsOf = (y: string) => [...coverage.monthsWithData].filter((m) => m.startsWith(y)).sort();

  // Like-for-like months for the change column.
  const compareMonths = monthsOf(latest).filter((m) => !coverage.partial.has(m));
  const priorMonths = compareMonths.map((m) => addMonths(m, -12));
  const canCompare = years.length > 1 && priorMonths.length > 0 && priorMonths.every((m) => coverage.monthsWithData.has(m));
  const compareSet = new Set(compareMonths);
  const priorSet = new Set(priorMonths);

  type Acc = { byYear: Map<string, number>; cur: number; prev: number };
  const byCategory = new Map<string, Acc>();
  const income: Acc = { byYear: new Map(), cur: 0, prev: 0 };
  const spending: Acc = { byYear: new Map(), cur: 0, prev: 0 };
  const add = (acc: Acc, r: SummaryItem, v: number) => {
    const y = r.month.slice(0, 4);
    acc.byYear.set(y, (acc.byYear.get(y) ?? 0) + v);
    if (compareSet.has(r.month)) acc.cur += v;
    if (priorSet.has(r.month)) acc.prev += v;
  };
  for (const r of rows) {
    const kind = kindOf(r.category);
    if (kind === "transfer") continue;
    if (kind === "income") {
      add(income, r, -r.total);
      continue;
    }
    if (!byCategory.has(r.category)) byCategory.set(r.category, { byYear: new Map(), cur: 0, prev: 0 });
    add(byCategory.get(r.category)!, r, r.total);
    add(spending, r, r.total);
  }
  const categories = [...byCategory.entries()].sort((a, b) => (b[1].byYear.get(latest) ?? 0) - (a[1].byYear.get(latest) ?? 0));
  const compareLabel = (() => {
    if (!canCompare) return null;
    const a = Number(compareMonths[0].slice(5, 7));
    const b = Number(compareMonths[compareMonths.length - 1].slice(5, 7));
    return a === 1 && b === 12 ? `${latest} vs ${Number(latest) - 1}` : `${monthName(a)}–${monthName(b)} vs ${Number(latest) - 1}`;
  })();

  const change = (acc: Acc, upIsGood: boolean) => {
    if (!canCompare || Math.abs(acc.prev) < 1) return <span className="text-gray-500">—</span>;
    const r = (acc.cur - acc.prev) / Math.abs(acc.prev);
    const flat = Math.abs(r) < 0.005;
    const good = flat ? null : r > 0 === upIsGood;
    return (
      <span className={good == null ? "text-gray-700" : good ? "text-green-800" : "text-red-700"}>
        <span aria-hidden>{flat ? "→" : r > 0 ? "▲" : "▼"} </span>
        {formatPercent(Math.abs(r))}
        <span className="sr-only">{r > 0 ? " up" : " down"}</span>
      </span>
    );
  };

  const cell = "px-3 py-2 text-right whitespace-nowrap tabular-nums";
  const net = (y: string) => (income.byYear.get(y) ?? 0) - (spending.byYear.get(y) ?? 0);

  return (
    <ChartCard title={title} subtitle={subtitle}>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-y border-gray-200 bg-gray-50">
              <th scope="col" className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-left font-semibold text-gray-700">
                Category
              </th>
              {years.map((y) => {
                const note = yearNote(y, monthsOf(y));
                const inProgress = monthsOf(y).some((m) => coverage.partial.has(m));
                return (
                  <th key={y} scope="col" className="px-3 py-2 text-right font-semibold whitespace-nowrap text-gray-700">
                    {y}
                    {(note || inProgress) && (
                      <span className="block text-xs font-normal text-gray-600">
                        {note}
                        {inProgress ? `${note ? ", " : ""}in progress` : ""}
                      </span>
                    )}
                  </th>
                );
              })}
              {compareLabel && (
                <th scope="col" className="border-l border-gray-200 px-3 py-2 text-right font-semibold whitespace-nowrap text-gray-700">
                  Change
                  <span className="block text-xs font-normal text-gray-600">{compareLabel}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {categories.map(([c, acc]) => (
              <tr key={c} className="hover:bg-gray-50">
                <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-normal text-gray-800">
                  {c}
                </th>
                {years.map((y) => (
                  <td key={y} className={`${cell} text-gray-800`}>
                    {acc.byYear.get(y) ? (
                      <Link href={hrefFor(c, y)} className="hover:text-blue-700 hover:underline">
                        {formatMoney(acc.byYear.get(y)!, { whole: true })}
                      </Link>
                    ) : (
                      <span className="text-gray-500">—</span>
                    )}
                  </td>
                ))}
                {compareLabel && <td className={`${cell} border-l border-gray-200`}>{change(acc, false)}</td>}
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t-2 border-gray-300 font-semibold">
            <tr className="bg-gray-50">
              <th scope="row" className="sticky left-0 z-10 bg-gray-50 px-3 py-2 text-left text-gray-900">
                Spending
              </th>
              {years.map((y) => (
                <td key={y} className={`${cell} text-gray-900`}>
                  {formatMoney(spending.byYear.get(y) ?? 0, { whole: true })}
                </td>
              ))}
              {compareLabel && <td className={`${cell} border-l border-gray-200`}>{change(spending, false)}</td>}
            </tr>
            <tr>
              <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-normal text-gray-800">
                {incomeLabel}
              </th>
              {years.map((y) => (
                <td key={y} className={`${cell} font-normal text-gray-800`}>
                  {formatMoney(income.byYear.get(y) ?? 0, { whole: true })}
                </td>
              ))}
              {compareLabel && <td className={`${cell} border-l border-gray-200 font-normal`}>{change(income, true)}</td>}
            </tr>
            <tr>
              <th scope="row" className="sticky left-0 z-10 bg-white px-3 py-2 text-left text-gray-900">
                Net
              </th>
              {years.map((y) => (
                <td key={y} className={`${cell} ${net(y) >= 0 ? "text-green-800" : "text-red-700"}`}>
                  {formatMoney(net(y), { whole: true, signed: true })}
                </td>
              ))}
              {compareLabel && <td className={`${cell} border-l border-gray-200`} />}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-xs text-gray-600">Transfers between your own accounts are left out. Amortized expenses count in the months they’re spread over.</p>
    </ChartCard>
  );
}
