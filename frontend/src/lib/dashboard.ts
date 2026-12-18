/**
 * Dashboard numbers, computed in the browser from GET /expenses/summary (all time, amortized,
 * month × category × property). Everything here is pure, so periods switch without refetching.
 *
 * Money: `total` = debits − credits. Spending = Σ total over "expense" categories (refunds lower it);
 * income = −Σ total over "income" categories; transfers are left out of both.
 */
import type { Category, CategoryKind, CoverageResponse, RentalProperty, SummaryItem } from "@/types/expense";
import { addMonths, isPartialMonth, monthRange, monthsBetween, samePeriodLastYear, spanContains, type MonthSpan } from "./period";

export type DashboardScope = "home" | "business";

export const REAL_STATE_CATEGORY = "Real State";
export const UNASSIGNED_PROPERTY = "Unassigned";

/**
 * Business = anything linked to a rental property, in any category, plus every "Real State" row
 * (rent not yet linked to a property included). Everything else is Home.
 */
export function isBusiness(category: string | null, propertyLinked: boolean): boolean {
  return propertyLinked || category === REAL_STATE_CATEGORY;
}

export function kindLookup(categories: Category[]): (name: string) => CategoryKind {
  const map = new Map(categories.map((c) => [c.name, c.kind ?? "expense"]));
  return (name) => map.get(name) ?? "expense";
}

export function scopeRows(rows: SummaryItem[], scope: DashboardScope): SummaryItem[] {
  return rows.filter((r) => isBusiness(r.category, r.property != null) === (scope === "business"));
}

export interface MonthTotals {
  spending: number;
  income: number;
  transfers: number;
  /** Positive side only (costs), and credits (money received), of non-transfer rows. */
  debits: number;
  credits: number;
}

const ZERO: MonthTotals = { spending: 0, income: 0, transfers: 0, debits: 0, credits: 0 };

export function totalsByMonth(rows: SummaryItem[], kindOf: (c: string) => CategoryKind): Map<string, MonthTotals> {
  const out = new Map<string, MonthTotals>();
  for (const r of rows) {
    const t = out.get(r.month) ?? { ...ZERO };
    const kind = kindOf(r.category);
    if (kind === "transfer") t.transfers += r.total;
    else {
      if (kind === "income") t.income -= r.total;
      else t.spending += r.total;
      t.debits += r.debits ?? Math.max(r.total, 0);
      t.credits += r.credits ?? Math.max(-r.total, 0);
    }
    out.set(r.month, t);
  }
  return out;
}

export function sumMonths(totals: Map<string, MonthTotals>, months: string[]): MonthTotals {
  const acc = { ...ZERO };
  for (const m of months) {
    const t = totals.get(m);
    if (!t) continue;
    acc.spending += t.spending;
    acc.income += t.income;
    acc.transfers += t.transfers;
    acc.debits += t.debits;
    acc.credits += t.credits;
  }
  return acc;
}

// ---------------------------------------------------------------------------- coverage

export interface Coverage {
  first: string; // YYYY-MM
  latest: string; // YYYY-MM
  lastDate: string | null; // YYYY-MM-DD
  monthsWithData: Set<string>;
  partial: Set<string>;
  years: string[]; // ascending
}

export function readCoverage(c: CoverageResponse | null, today: string): Coverage {
  const months = c?.months ?? [];
  const latest = c?.last_date?.slice(0, 7) ?? today.slice(0, 7);
  const partial = new Set(months.filter((m) => isPartialMonth(m.month, m.last_date, today)).map((m) => m.month));
  // The current calendar month counts as in progress even before its first transaction arrives.
  if (latest >= today.slice(0, 7)) partial.add(today.slice(0, 7));
  return {
    first: c?.first_date?.slice(0, 7) ?? latest,
    latest,
    lastDate: c?.last_date ?? null,
    monthsWithData: new Set(months.map((m) => m.month)),
    partial,
    years: (c?.years ?? []).map((y) => y.year),
  };
}

/** Months of the span whose data is complete (not partial). */
export function completeMonths(span: MonthSpan, cov: Coverage): string[] {
  return monthRange(span.from, span.to).filter((m) => !cov.partial.has(m));
}

export interface Comparison {
  /** Months compared in the current span (complete months only). */
  current: string[];
  /** The same months a year earlier. */
  previous: string[];
  /** False when the earlier months are missing from the data. */
  available: boolean;
  label: string;
}

/**
 * Like-for-like: the span's complete months vs the same months one year earlier, e.g.
 * Jan–Oct 2026 vs Jan–Oct 2025 while November is still coming in.
 */
export function yearOverYear(span: MonthSpan, cov: Coverage, monthLabel: (ym: string) => string): Comparison {
  const current = completeMonths(span, cov);
  const previous = current.map((m) => addMonths(m, -12));
  const available = previous.length > 0 && previous.every((m) => cov.monthsWithData.has(m));
  const prevSpan = samePeriodLastYear(span);
  const label =
    previous.length === 0
      ? `vs ${monthLabel(prevSpan.from)}`
      : previous.length === 1
        ? `vs ${monthLabel(previous[0])}`
        : `vs ${monthLabel(previous[0])} – ${monthLabel(previous[previous.length - 1])}`;
  return { current, previous, available, label };
}

export function ratio(current: number, previous: number): number | null {
  if (!Number.isFinite(previous) || Math.abs(previous) < 0.005) return null;
  return (current - previous) / Math.abs(previous);
}

// ---------------------------------------------------------------------------- charts

/** The months a time chart shows: the span, or the 12 months ending there when the span is short. */
export function chartMonths(span: MonthSpan, first: string): string[] {
  const n = monthsBetween(span.from, span.to);
  const from = n >= 3 ? span.from : addMonths(span.to, -11) < first ? first : addMonths(span.to, -11);
  return monthRange(from, span.to);
}

export type Granularity = "month" | "quarter" | "year";

export function bucketOf(month: string, g: Granularity): string {
  if (g === "month") return month;
  if (g === "year") return month.slice(0, 4);
  return `${month.slice(0, 4)}-Q${Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1}`;
}

export function defaultGranularity(months: number): Granularity {
  return months > 24 ? "quarter" : "month";
}

/** Spending per category (expense kind) for a set of months, largest first. */
export function spendingByCategory(rows: SummaryItem[], months: Set<string>, kindOf: (c: string) => CategoryKind): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) {
    if (!months.has(r.month) || kindOf(r.category) !== "expense") continue;
    out.set(r.category, (out.get(r.category) ?? 0) + r.total);
  }
  return new Map([...out.entries()].sort((a, b) => b[1] - a[1]));
}

// ---------------------------------------------------------------------------- business

export interface PropertyFigures {
  property: string;
  propertyId: number | null;
  collected: number;
  expenses: number;
  noi: number;
  expected: number | null;
  /** Rent collected in the months `expected` covers (complete months), for the collection rate. */
  collectedForRate?: number;
}

/**
 * Per property, for the given months: rent collected (credits on income-kind rows), property
 * expenses (everything else, net of refunds) and NOI = collected − expenses = −Σ total.
 * Expected rent = monthly_rent × the months, for properties that have a rent set.
 */
export function propertyFigures(
  rows: SummaryItem[],
  months: string[],
  kindOf: (c: string) => CategoryKind,
  properties: RentalProperty[]
): PropertyFigures[] {
  const inMonths = new Set(months);
  const byProperty = new Map<string, { collected: number; net: number }>();
  for (const r of rows) {
    if (!inMonths.has(r.month)) continue;
    const kind = kindOf(r.category);
    if (kind === "transfer") continue;
    const key = r.property ?? UNASSIGNED_PROPERTY;
    const acc = byProperty.get(key) ?? { collected: 0, net: 0 };
    if (kind === "income") acc.collected += r.credits ?? Math.max(-r.total, 0);
    acc.net += r.total;
    byProperty.set(key, acc);
  }
  const names = new Set([...properties.map((p) => p.alias), ...byProperty.keys()]);
  return [...names]
    .map((name) => {
      const acc = byProperty.get(name) ?? { collected: 0, net: 0 };
      const prop = properties.find((p) => p.alias === name);
      const noi = -acc.net;
      return {
        property: name,
        propertyId: prop?.id ?? null,
        collected: acc.collected,
        expenses: acc.collected - noi,
        noi,
        expected: prop?.monthly_rent != null ? prop.monthly_rent * months.length : null,
      };
    })
    .sort((a, b) => (a.property === UNASSIGNED_PROPERTY ? 1 : b.property === UNASSIGNED_PROPERTY ? -1 : a.property.localeCompare(b.property)));
}

export function spanMonths(span: MonthSpan): string[] {
  return monthRange(span.from, span.to);
}

export { spanContains };
