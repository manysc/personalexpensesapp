/**
 * Date math on "YYYY-MM-DD" and "YYYY-MM" strings only. `Date` + `toISOString()` shifts a day in
 * timezones ahead of UTC, so nothing here goes through it.
 */

export type YearMonth = string; // "YYYY-MM"

const pad = (n: number) => String(n).padStart(2, "0");

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function ymParts(ym: YearMonth): [number, number] {
  const [y, m] = ym.split("-").map(Number);
  return [y, m];
}

export function addMonths(ym: YearMonth, n: number): YearMonth {
  const [y, m] = ymParts(ym);
  const index = y * 12 + (m - 1) + n;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

/** Inclusive month count from a to b ("2026-01", "2026-03" → 3). */
export function monthsBetween(a: YearMonth, b: YearMonth): number {
  const [ya, ma] = ymParts(a);
  const [yb, mb] = ymParts(b);
  return yb * 12 + mb - (ya * 12 + ma) + 1;
}

/** Every month from a to b inclusive. */
export function monthRange(a: YearMonth, b: YearMonth): YearMonth[] {
  const n = monthsBetween(a, b);
  return Array.from({ length: Math.max(n, 0) }, (_, i) => addMonths(a, i));
}

export function monthBounds(ym: YearMonth): { from: string; to: string } {
  const [y, m] = ymParts(ym);
  return { from: `${ym}-01`, to: `${ym}-${pad(daysInMonth(y, m))}` };
}

export function yearBounds(year: number | string): { from: string; to: string } {
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

/** Today in the browser's local time, as YYYY-MM-DD. */
export function todayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A month range [from, to] (both "YYYY-MM"), the unit every dashboard comparison works in. */
export interface MonthSpan {
  from: YearMonth;
  to: YearMonth;
}

/** The same months one year earlier. */
export function samePeriodLastYear(span: MonthSpan): MonthSpan {
  return { from: addMonths(span.from, -12), to: addMonths(span.to, -12) };
}

/** The span of equal length right before this one. */
export function previousPeriod(span: MonthSpan): MonthSpan {
  const n = monthsBetween(span.from, span.to);
  return { from: addMonths(span.from, -n), to: addMonths(span.from, -1) };
}

export function spanContains(span: MonthSpan, ym: YearMonth): boolean {
  return ym >= span.from && ym <= span.to;
}

export function spanToDates(span: MonthSpan): { from: string; to: string } {
  return { from: monthBounds(span.from).from, to: monthBounds(span.to).to };
}

/**
 * A month is partial ("in progress") when it is the current calendar month, or its latest
 * transaction comes before the month's last day minus `graceDays` (statements close mid-month,
 * and the last days of a month are often quiet).
 */
export function isPartialMonth(ym: YearMonth, lastDate: string | undefined, today: string, graceDays = 3): boolean {
  if (ym >= today.slice(0, 7)) return true;
  if (!lastDate) return false;
  const [y, m] = ymParts(ym);
  const lastDay = Number(lastDate.slice(8, 10));
  return lastDate.slice(0, 7) === ym && lastDay < daysInMonth(y, m) - graceDays;
}

// ---------------------------------------------------------------------------- dashboard periods

export type PeriodKind = "ytd" | "12m" | "month" | "year" | "all" | "custom";

export interface Period {
  kind: PeriodKind;
  /** month: "YYYY-MM"; year: "YYYY"; custom: unused (see from/to). */
  value?: string;
  from?: YearMonth;
  to?: YearMonth;
}

export function parsePeriod(raw: string | null, from: string | null, to: string | null): Period {
  if (!raw) return { kind: "ytd" };
  const [kind, value] = raw.split(":");
  switch (kind) {
    case "ytd":
    case "12m":
    case "all":
      return { kind };
    case "month":
      return /^\d{4}-\d{2}$/.test(value ?? "") ? { kind, value } : { kind: "ytd" };
    case "year":
      return /^\d{4}$/.test(value ?? "") ? { kind, value } : { kind: "ytd" };
    case "custom":
      return from && to && /^\d{4}-\d{2}$/.test(from) && /^\d{4}-\d{2}$/.test(to)
        ? { kind, from: from <= to ? from : to, to: from <= to ? to : from }
        : { kind: "ytd" };
    default:
      return { kind: "ytd" };
  }
}

export function serializePeriod(p: Period): Record<string, string> {
  switch (p.kind) {
    case "month":
    case "year":
      return { period: `${p.kind}:${p.value}` };
    case "custom":
      return { period: "custom", from: p.from ?? "", to: p.to ?? "" };
    case "ytd":
      return {};
    default:
      return { period: p.kind };
  }
}

/**
 * The months a period covers. `latest` is the last month with data (or today's month), so
 * "This year" and "Last 12 months" end where the data ends instead of in empty future months.
 */
export function periodSpan(p: Period, latest: YearMonth, first: YearMonth): MonthSpan {
  const currentYear = latest.slice(0, 4);
  switch (p.kind) {
    case "ytd":
      return { from: `${currentYear}-01`, to: latest };
    case "12m":
      return { from: addMonths(latest, -11), to: latest };
    case "month":
      return { from: p.value!, to: p.value! };
    case "year":
      return { from: `${p.value}-01`, to: p.value === currentYear ? latest : `${p.value}-12` };
    case "all":
      return { from: first, to: latest };
    case "custom":
      return { from: p.from!, to: p.to! };
  }
}

export function periodLabel(p: Period, span: MonthSpan, monthLabel: (ym: string) => string): string {
  switch (p.kind) {
    case "ytd":
      return `This year (${monthLabel(span.from)} – ${monthLabel(span.to)})`;
    case "12m":
      return "Last 12 months";
    case "month":
      return monthLabel(p.value!);
    case "year":
      return p.value!;
    case "all":
      return "All time";
    case "custom":
      return `${monthLabel(span.from)} – ${monthLabel(span.to)}`;
  }
}
