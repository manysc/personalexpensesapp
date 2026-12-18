"use client";

import SegmentedControl from "@/components/ui/SegmentedControl";
import { AXIS, GRID, INK, SERIES } from "@/lib/categoryColors";
import { bucketOf, defaultGranularity, type Granularity } from "@/lib/dashboard";
import { formatMonth, formatPercent } from "@/lib/format";
import { useState } from "react";
import { Bar, CartesianGrid, Cell, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard, ChartTooltip, moneyTick } from "./ChartCard";

interface Props {
  title: string;
  subtitle?: string;
  months: string[];
  /** Money in and money out per month (both positive). */
  inflow: Map<string, number>;
  outflow: Map<string, number>;
  inLabel: string;
  outLabel: string;
  netLabel: string;
  partial: Set<string>;
  /** The selected months, highlighted when the chart shows more than them. */
  highlight?: Set<string>;
  onSelectMonth?: (ym: string) => void;
  /** Show "savings rate" (net ÷ in) in the tooltip. */
  rateLabel?: string;
}

function bucketLabel(bucket: string, g: Granularity): string {
  if (g === "month") return formatMonth(bucket);
  if (g === "quarter") return `${bucket.slice(5)} ${bucket.slice(0, 4)}`;
  return bucket;
}

/** Money in vs money out per month (or quarter), with the difference as a line on the same axis. */
export default function CashFlowChart({ title, subtitle, months, inflow, outflow, inLabel, outLabel, netLabel, partial, highlight, onSelectMonth, rateLabel }: Props) {
  const [granularity, setGranularity] = useState<Granularity>(defaultGranularity(months.length));
  const g = months.length <= 3 ? "month" : granularity;

  const buckets = new Map<string, { in: number; out: number; months: string[] }>();
  for (const m of months) {
    const b = bucketOf(m, g);
    const acc = buckets.get(b) ?? { in: 0, out: 0, months: [] };
    acc.in += inflow.get(m) ?? 0;
    acc.out += outflow.get(m) ?? 0;
    acc.months.push(m);
    buckets.set(b, acc);
  }
  const rows = [...buckets.entries()].map(([bucket, v]) => ({
    bucket,
    label: bucketLabel(bucket, g),
    [inLabel]: Math.round(v.in * 100) / 100,
    [outLabel]: Math.round(v.out * 100) / 100,
    [netLabel]: Math.round((v.in - v.out) * 100) / 100,
    partial: v.months.some((m) => partial.has(m)),
    highlighted: highlight ? v.months.some((m) => highlight.has(m)) : true,
  }));

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      actions={
        months.length > 3 ? (
          <SegmentedControl
            label="Group by"
            size="sm"
            value={g}
            onChange={setGranularity}
            options={[
              { value: "month", label: "Month" },
              { value: "quarter", label: "Quarter" },
              { value: "year", label: "Year" },
            ]}
          />
        ) : undefined
      }
    >
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={rows}
            margin={{ top: 8, right: 16, left: 8, bottom: 0 }}
            barGap={2}
            onClick={(state) => {
              const idx = state?.activeTooltipIndex;
              const row = idx != null ? rows[Number(idx)] : undefined;
              if (onSelectMonth && row && g === "month") onSelectMonth(row.bucket);
            }}
            style={{ cursor: onSelectMonth && g === "month" ? "pointer" : undefined }}
          >
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#52514e" }} axisLine={{ stroke: AXIS }} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
            <YAxis tickFormatter={moneyTick} tick={{ fontSize: 12, fill: "#52514e" }} axisLine={false} tickLine={false} width={64} />
            <Tooltip
              cursor={{ fill: "rgba(11,11,11,0.04)" }}
              content={(props) => (
                <ChartTooltip
                  {...props}
                  title={(label) => {
                    const row = rows.find((r) => r.label === label);
                    return row?.partial ? `${label} (in progress)` : label;
                  }}
                  footer={
                    rateLabel
                      ? (label) => {
                          const row = rows.find((r) => r.label === label);
                          if (!row) return null;
                          const income = Number(row[inLabel]);
                          return `${rateLabel}: ${income > 0 ? formatPercent(Number(row[netLabel]) / income) : "—"}`;
                        }
                      : undefined
                  }
                />
              )}
            />
            <Legend formatter={(value) => <span style={{ color: "#52514e" }}>{value}</span>} verticalAlign="top" align="right" height={28} wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey={inLabel} fill={SERIES[0]} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
              {rows.map((r) => (
                <Cell key={r.bucket} fillOpacity={r.highlighted ? (r.partial ? 0.55 : 1) : 0.3} />
              ))}
            </Bar>
            <Bar dataKey={outLabel} fill={SERIES[1]} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
              {rows.map((r) => (
                <Cell key={r.bucket} fillOpacity={r.highlighted ? (r.partial ? 0.55 : 1) : 0.3} />
              ))}
            </Bar>
            <Line dataKey={netLabel} stroke={INK} strokeWidth={2} dot={{ r: 3, fill: INK, stroke: "#ffffff", strokeWidth: 2 }} type="linear" isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {rows.some((r) => r.partial) && <p className="mt-2 text-xs text-gray-600">The last {g === "month" ? "month" : "bucket"} is still coming in.</p>}
    </ChartCard>
  );
}
