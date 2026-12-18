"use client";

import SegmentedControl from "@/components/ui/SegmentedControl";
import { AXIS, GRID, MUTED, MUTED_STRONG, SERIES } from "@/lib/categoryColors";
import { formatMoney, monthName } from "@/lib/format";
import { useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard, ChartTooltip, moneyTick } from "./ChartCard";

interface Props {
  title: string;
  subtitle?: string;
  /** Value per "YYYY-MM". */
  values: Map<string, number>;
  /** Years to draw, ascending; the last is emphasized. At most 3 read well. */
  years: string[];
  partial: Set<string>;
  onSelectMonth?: (ym: string) => void;
}

const PARTIAL_SUFFIX = " (in progress)";

/**
 * One line per year over Jan–Dec. The latest year is the accent, earlier years recede; months still
 * coming in are drawn dashed. Monthly or cumulative ("are we ahead of last year?").
 */
export default function YearOverYearChart({ title, subtitle, values, years, partial, onSelectMonth }: Props) {
  const [mode, setMode] = useState<"monthly" | "cumulative">("cumulative");
  const shown = years.slice(-3);
  const current = shown[shown.length - 1];
  const colorOf = (year: string) => (year === current ? SERIES[0] : year === shown[shown.length - 2] ? MUTED_STRONG : MUTED);

  // Cumulative sums; a year's line stops at its last month with data.
  const series = new Map<string, (number | null)[]>();
  for (const y of shown) {
    let running = 0;
    const points: (number | null)[] = [];
    for (let m = 1; m <= 12; m++) {
      const key = `${y}-${String(m).padStart(2, "0")}`;
      const v = values.get(key);
      if (v == null) {
        points.push(null);
        continue;
      }
      running += v;
      points.push(mode === "cumulative" ? running : v);
    }
    // Trailing months without data stay empty, not flat.
    series.set(y, points);
  }

  const rows = Array.from({ length: 12 }, (_, i) => {
    const row: Record<string, number | string | null> = { month: i + 1, label: monthName(i + 1) };
    for (const y of shown) {
      const v = series.get(y)![i];
      const ym = `${y}-${String(i + 1).padStart(2, "0")}`;
      const isPartial = partial.has(ym);
      // The solid line covers complete months; the dashed one joins the last complete month to the partial ones.
      row[y] = isPartial ? null : v;
      const next = `${y}-${String(i + 2).padStart(2, "0")}`;
      row[`${y}${PARTIAL_SUFFIX}`] = isPartial || (i < 11 && partial.has(next)) ? v : null;
    }
    return row;
  });
  const hasPartial = shown.some((y) => rows.some((r) => r[`${y}${PARTIAL_SUFFIX}`] != null));

  // End-of-line label for the current year (selective direct label).
  const lastIndex = (() => {
    const pts = series.get(current) ?? [];
    for (let i = pts.length - 1; i >= 0; i--) if (pts[i] != null) return i;
    return -1;
  })();

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      actions={
        <SegmentedControl
          label="Show"
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: "cumulative", label: "Running total" },
            { value: "monthly", label: "By month" },
          ]}
        />
      }
    >
      {lastIndex >= 0 && (
        <p className="mb-2 text-sm text-gray-700">
          <span className="font-semibold text-gray-900">{current}</span>{" "}
          {mode === "cumulative" ? "so far" : `in ${monthName(lastIndex + 1)}`}:{" "}
          <span className="font-semibold text-gray-900">{formatMoney(series.get(current)![lastIndex], { whole: true })}</span>
          {shown.length > 1 && series.get(shown[shown.length - 2])![lastIndex] != null && (
            <>
              {" "}
              · {shown[shown.length - 2]} by {monthName(lastIndex + 1)}:{" "}
              <span className="font-semibold text-gray-900">{formatMoney(series.get(shown[shown.length - 2])![lastIndex], { whole: true })}</span>
            </>
          )}
        </p>
      )}
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={rows}
            margin={{ top: 8, right: 16, left: 8, bottom: 0 }}
            onClick={(state) => {
              const idx = state?.activeTooltipIndex;
              if (onSelectMonth && idx != null && current) onSelectMonth(`${current}-${String(Number(idx) + 1).padStart(2, "0")}`);
            }}
            style={{ cursor: onSelectMonth ? "pointer" : undefined }}
          >
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#52514e" }} axisLine={{ stroke: AXIS }} tickLine={false} />
            <YAxis tickFormatter={moneyTick} tick={{ fontSize: 12, fill: "#52514e" }} axisLine={false} tickLine={false} width={64} />
            <Tooltip
              content={(props) => (
                <ChartTooltip
                  {...props}
                  rows={(payload) => {
                    const month = Number((payload[0]?.payload as { month?: number } | undefined)?.month ?? 0);
                    return shown
                      .slice()
                      .reverse()
                      .map((y) => {
                        const solid = payload.find((p) => p.dataKey === y)?.value;
                        const dashed = payload.find((p) => p.dataKey === `${y}${PARTIAL_SUFFIX}`)?.value;
                        const v = solid ?? dashed;
                        const inProgress = partial.has(`${y}-${String(month).padStart(2, "0")}`);
                        return v == null ? null : { name: inProgress ? `${y} (in progress)` : y, value: Number(v), color: colorOf(y), dashed: inProgress };
                      })
                      .filter((r): r is NonNullable<typeof r> => r != null);
                  }}
                  footer={onSelectMonth ? () => "Click to open this month" : undefined}
                />
              )}
            />
            <Legend
              verticalAlign="top"
              align="right"
              height={28}
              iconType="plainline"
              wrapperStyle={{ fontSize: 12 }}
            />
            {shown.map((y) => (
              <Line
                key={y}
                type="monotone"
                dataKey={y}
                name={y}
                stroke={colorOf(y)}
                strokeWidth={y === current ? 2.5 : 2}
                dot={false}
                activeDot={{ r: 4, stroke: "#ffffff", strokeWidth: 2 }}
                connectNulls={false}
                isAnimationActive={false}
              />
            ))}
            {hasPartial &&
              shown.map((y) => (
                <Line
                  key={`${y}-partial`}
                  type="monotone"
                  dataKey={`${y}${PARTIAL_SUFFIX}`}
                  name={`${y}${PARTIAL_SUFFIX}`}
                  stroke={colorOf(y)}
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                  activeDot={{ r: 4, stroke: "#ffffff", strokeWidth: 2 }}
                  legendType="none"
                  isAnimationActive={false}
                />
              ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {hasPartial && <p className="mt-2 text-xs text-gray-600">Dashed: a month still coming in (its statements aren’t all imported yet).</p>}
    </ChartCard>
  );
}
