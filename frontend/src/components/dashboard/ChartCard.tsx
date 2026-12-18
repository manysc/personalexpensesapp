"use client";

import { formatMoney } from "@/lib/format";
import type { TooltipContentProps } from "recharts";

/** A titled card for one chart or table; `actions` sit at the top right (toggles, links). */
export function ChartCard({
  title,
  subtitle,
  actions,
  children,
  className = "",
  id,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} aria-label={title} className={`break-inside-avoid rounded-lg border border-gray-200 bg-white p-5 shadow-xs ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-gray-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-gray-600">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

interface TooltipRow {
  name: string;
  value: number;
  color: string;
  dashed?: boolean;
}

/**
 * Tooltip body: the value leads, the series follows, keyed with a short line in the series color.
 * Rows come from Recharts' payload, filtered and renamed by `rows`.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  title,
  rows,
  footer,
}: Partial<Pick<TooltipContentProps, "active" | "payload" | "label">> & {
  title?: (label: string) => string;
  rows?: (payload: NonNullable<TooltipContentProps["payload"]>) => TooltipRow[];
  footer?: (label: string) => React.ReactNode;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const items: TooltipRow[] = rows
    ? rows(payload)
    : payload
        .filter((p) => p.value != null)
        .map((p) => ({ name: String(p.name ?? p.dataKey ?? ""), value: Number(p.value), color: String(p.color ?? p.stroke ?? p.fill ?? "#898781") }));
  const heading = title ? title(String(label ?? "")) : String(label ?? "");
  return (
    <div className="min-w-44 rounded-md border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-medium text-gray-700">{heading}</p>
      <ul className="space-y-0.5">
        {items.map((item) => (
          <li key={item.name} className="flex items-center gap-2">
            <svg aria-hidden width="14" height="4" className="shrink-0">
              <line x1="0" y1="2" x2="14" y2="2" stroke={item.color} strokeWidth="3" strokeLinecap="round" strokeDasharray={item.dashed ? "3 2" : undefined} />
            </svg>
            <span className="font-semibold text-gray-900 tabular-nums">{formatMoney(item.value)}</span>
            <span className="text-gray-600">{item.name}</span>
          </li>
        ))}
      </ul>
      {footer && <div className="mt-1 border-t border-gray-100 pt-1 text-gray-600">{footer(String(label ?? ""))}</div>}
    </div>
  );
}

/** Y-axis ticks: whole dollars under 10K, compact above. */
export const moneyTick = (v: number) => formatMoney(v, { compact: true });
