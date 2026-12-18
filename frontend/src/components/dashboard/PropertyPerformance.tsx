"use client";

import { AXIS, GRID, MUTED, MUTED_STRONG, SERIES } from "@/lib/categoryColors";
import { UNASSIGNED_PROPERTY, type PropertyFigures } from "@/lib/dashboard";
import { formatMoney, formatPercent } from "@/lib/format";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard, ChartTooltip, moneyTick } from "./ChartCard";

interface TableProps {
  figures: PropertyFigures[];
  /** NOI for the same months a year earlier, by property; omitted when there's no earlier data. */
  priorNoi?: Map<string, number>;
  priorLabel: string;
  from: string;
  to: string;
}

/** Rent collected vs expected, costs and NOI per property for the period (Stessa-style rent roll). */
export function PropertyTable({ figures, priorNoi, priorLabel, from, to }: TableProps) {
  const totals = figures.reduce(
    (acc, f) => ({
      collected: acc.collected + f.collected,
      collectedForRate: acc.collectedForRate + (f.expected != null ? (f.collectedForRate ?? f.collected) : 0),
      expected: f.expected != null ? (acc.expected ?? 0) + f.expected : acc.expected,
      expenses: acc.expenses + f.expenses,
      noi: acc.noi + f.noi,
    }),
    { collected: 0, collectedForRate: 0, expected: null as number | null, expenses: 0, noi: 0 }
  );
  const cell = "px-3 py-2 text-right whitespace-nowrap tabular-nums";

  return (
    <ChartCard title="Properties" subtitle="Rent collected against the rent you expect, costs, and net operating income (NOI = rent − costs)">
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-y border-gray-200 bg-gray-50 text-gray-700">
              <th scope="col" className="px-3 py-2 text-left font-semibold">
                Property
              </th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">
                Rent collected
              </th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">
                Expected
              </th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">
                Collected
              </th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">
                Costs
              </th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">
                NOI
              </th>
              {priorNoi && (
                <th scope="col" className="px-3 py-2 text-right font-semibold">
                  NOI {priorLabel.replace(/^vs /, "")}
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {figures.map((f) => {
              const rate = f.expected && f.expected > 0 ? (f.collectedForRate ?? f.collected) / f.expected : null;
              const params = new URLSearchParams({ date_from: from, date_to: to });
              if (f.propertyId != null) params.set("property_id", String(f.propertyId));
              return (
                <tr key={f.property} className="hover:bg-gray-50">
                  <th scope="row" className="px-3 py-2 text-left font-medium text-gray-900">
                    {f.propertyId != null ? (
                      <Link href={`/expenses?${params}`} className="hover:text-blue-700 hover:underline">
                        {f.property}
                      </Link>
                    ) : (
                      <span title="Real State rows not linked to a property yet">{f.property === UNASSIGNED_PROPERTY ? "Not linked to a property" : f.property}</span>
                    )}
                  </th>
                  <td className={`${cell} text-gray-900`}>{formatMoney(f.collected, { whole: true })}</td>
                  <td className={`${cell} text-gray-800`}>
                    {f.expected != null ? (
                      formatMoney(f.expected, { whole: true })
                    ) : f.propertyId != null ? (
                      <Link href="/rentals" className="text-xs font-medium text-blue-700 hover:underline">
                        Set rent
                      </Link>
                    ) : (
                      <span className="text-gray-500">—</span>
                    )}
                  </td>
                  <td className={`${cell} ${rate == null ? "text-gray-500" : rate >= 0.98 ? "text-green-800" : "text-amber-800"}`}>
                    {rate == null ? "—" : (
                      <>
                        {rate < 0.98 && <span aria-hidden>! </span>}
                        {formatPercent(rate)}
                      </>
                    )}
                  </td>
                  <td className={`${cell} text-gray-800`}>{formatMoney(f.expenses, { whole: true })}</td>
                  <td className={`${cell} font-semibold ${f.noi >= 0 ? "text-green-800" : "text-red-700"}`}>{formatMoney(f.noi, { whole: true, signed: true })}</td>
                  {priorNoi && <td className={`${cell} text-gray-700`}>{priorNoi.has(f.property) ? formatMoney(priorNoi.get(f.property)!, { whole: true, signed: true }) : "—"}</td>}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-gray-300 bg-gray-50 font-semibold">
            <tr>
              <th scope="row" className="px-3 py-2 text-left text-gray-900">
                All properties
              </th>
              <td className={`${cell} text-gray-900`}>{formatMoney(totals.collected, { whole: true })}</td>
              <td className={`${cell} text-gray-900`}>{totals.expected != null ? formatMoney(totals.expected, { whole: true }) : "—"}</td>
              <td className={`${cell} text-gray-900`}>{totals.expected ? formatPercent(totals.collectedForRate / totals.expected) : "—"}</td>
              <td className={`${cell} text-gray-900`}>{formatMoney(totals.expenses, { whole: true })}</td>
              <td className={`${cell} ${totals.noi >= 0 ? "text-green-800" : "text-red-700"}`}>{formatMoney(totals.noi, { whole: true, signed: true })}</td>
              {priorNoi && <td className={`${cell} text-gray-700`}>{formatMoney([...priorNoi.values()].reduce((s, v) => s + v, 0), { whole: true, signed: true })}</td>}
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-xs text-gray-600">Expected rent counts the period’s complete months. “Collected” below 98% is flagged with “!”.</p>
    </ChartCard>
  );
}

interface ChartProps {
  /** year → property → NOI */
  noiByYear: Map<string, Map<string, number>>;
  /** year → note such as "Jan–Nov" */
  yearNotes: Map<string, string | null>;
}

/** NOI per property, one bar per year: the latest year in the accent, earlier years muted. */
export function NoiByYearChart({ noiByYear, yearNotes }: ChartProps) {
  const years = [...noiByYear.keys()].sort().slice(-3);
  const latest = years[years.length - 1];
  const colorOf = (y: string) => (y === latest ? SERIES[0] : y === years[years.length - 2] ? MUTED_STRONG : MUTED);
  const properties = [...new Set(years.flatMap((y) => [...noiByYear.get(y)!.keys()]))].sort((a, b) =>
    a === UNASSIGNED_PROPERTY ? 1 : b === UNASSIGNED_PROPERTY ? -1 : a.localeCompare(b)
  );
  const label = (y: string) => (yearNotes.get(y) ? `${y} (${yearNotes.get(y)})` : y);
  const rows = properties.map((p) => {
    const row: Record<string, string | number> = { property: p === UNASSIGNED_PROPERTY ? "Not linked" : p };
    for (const y of years) row[label(y)] = Math.round((noiByYear.get(y)?.get(p) ?? 0) * 100) / 100;
    return row;
  });
  if (properties.length === 0) return null;

  return (
    <ChartCard title="NOI by year" subtitle="Net operating income per property; a partial year shows the months imported so far">
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 8, right: 16, left: 8, bottom: 0 }} barGap={2}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="property" tick={{ fontSize: 12, fill: "#52514e" }} axisLine={{ stroke: AXIS }} tickLine={false} />
            <YAxis tickFormatter={moneyTick} tick={{ fontSize: 12, fill: "#52514e" }} axisLine={false} tickLine={false} width={64} />
            <Tooltip cursor={{ fill: "rgba(11,11,11,0.04)" }} content={(props) => <ChartTooltip {...props} />} />
            <Legend formatter={(value) => <span style={{ color: "#52514e" }}>{value}</span>} verticalAlign="top" align="right" height={28} wrapperStyle={{ fontSize: 12 }} />
            {years.map((y) => (
              <Bar key={y} dataKey={label(y)} fill={colorOf(y)} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}
