"use client";

import { AXIS, GRID, MUTED, OTHER_CATEGORIES, colorOf } from "@/lib/categoryColors";
import { formatMonth } from "@/lib/format";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard, ChartTooltip, moneyTick } from "./ChartCard";

interface Props {
  title: string;
  subtitle?: string;
  months: string[];
  /** category → month → amount (already limited to what should be stacked) */
  values: Map<string, Map<string, number>>;
  colors: Map<string, string>;
  partial: Set<string>;
  onSelectMonth?: (ym: string) => void;
  actions?: React.ReactNode;
}

/**
 * Month columns split by category. Categories without a fixed color (beyond the 7 biggest) fold
 * into one gray "Other categories" segment, so no hue is ever generated or reused.
 */
export default function MonthlyStackedChart({ title, subtitle, months, values, colors, partial, onSelectMonth, actions }: Props) {
  const named = [...values.keys()].filter((c) => colors.has(c));
  const folded = [...values.keys()].filter((c) => !colors.has(c));
  // Biggest at the bottom, so the largest segments share the baseline and compare easily.
  const totalOf = (c: string) => months.reduce((s, m) => s + (values.get(c)?.get(m) ?? 0), 0);
  named.sort((a, b) => totalOf(b) - totalOf(a));
  const series = [...named, ...(folded.length ? [OTHER_CATEGORIES] : [])];

  const rows = months.map((m) => {
    const row: Record<string, number | string> = { month: m, label: formatMonth(m, months.length > 12 ? false : true) };
    for (const c of named) row[c] = Math.round((values.get(c)?.get(m) ?? 0) * 100) / 100;
    if (folded.length) row[OTHER_CATEGORIES] = Math.round(folded.reduce((s, c) => s + (values.get(c)?.get(m) ?? 0), 0) * 100) / 100;
    return row;
  });

  return (
    <ChartCard title={title} subtitle={subtitle} actions={actions}>
      <div className="h-80">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={rows}
            margin={{ top: 8, right: 16, left: 8, bottom: 0 }}
            onClick={(state) => {
              const idx = state?.activeTooltipIndex;
              const row = idx != null ? rows[Number(idx)] : undefined;
              if (onSelectMonth && row) onSelectMonth(String(row.month));
            }}
            style={{ cursor: onSelectMonth ? "pointer" : undefined }}
          >
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#52514e" }} axisLine={{ stroke: AXIS }} tickLine={false} />
            <YAxis tickFormatter={moneyTick} tick={{ fontSize: 12, fill: "#52514e" }} axisLine={false} tickLine={false} width={64} />
            <Tooltip
              cursor={{ fill: "rgba(11,11,11,0.04)" }}
              content={(props) => (
                <ChartTooltip
                  {...props}
                  title={(label) => {
                    const row = rows.find((r) => r.label === label);
                    const m = row ? String(row.month) : "";
                    return `${row ? formatMonth(m) : label}${partial.has(m) ? " (in progress)" : ""}`;
                  }}
                  rows={(payload) =>
                    payload
                      .filter((p) => Number(p.value) !== 0)
                      .map((p) => ({ name: String(p.name), value: Number(p.value), color: String(p.color ?? p.fill) }))
                      .reverse()
                  }
                  footer={onSelectMonth ? () => "Click to open this month" : undefined}
                />
              )}
            />
            <Legend formatter={(value) => <span style={{ color: "#52514e" }}>{value}</span>} verticalAlign="bottom" wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
            {series.map((c, i) => (
              <Bar
                key={c}
                dataKey={c}
                stackId="a"
                fill={c === OTHER_CATEGORIES ? MUTED : colorOf(colors, c)}
                stroke="#ffffff"
                strokeWidth={1}
                maxBarSize={28}
                radius={i === series.length - 1 ? [4, 4, 0, 0] : undefined}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      {folded.length > 0 && <p className="mt-2 text-xs text-gray-600">{OTHER_CATEGORIES}: {folded.sort().join(", ")}.</p>}
    </ChartCard>
  );
}
