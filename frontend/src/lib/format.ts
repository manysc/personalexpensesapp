/** One place for how money, dates and months read across the app (en-US, USD). */

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const moneyWhole = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const moneyCompact = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

export interface MoneyOptions {
  /** $12.9K instead of $12,903.10 (axes, stat tiles). */
  compact?: boolean;
  /** Drop cents ($12,903). */
  whole?: boolean;
  /** Prefix + on positive values (deltas). */
  signed?: boolean;
}

export function formatMoney(value: number | null | undefined, opts: MoneyOptions = {}): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const fmt = opts.compact && Math.abs(value) >= 10_000 ? moneyCompact : opts.whole || opts.compact ? moneyWhole : money;
  const text = fmt.format(value);
  return opts.signed && value > 0 ? `+${text}` : text;
}

export function formatPercent(value: number | null | undefined, digits = 0, signed = false): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const text = `${(value * 100).toFixed(digits)}%`;
  return signed && value > 0 ? `+${text}` : text;
}

/** "2026-03-14" (or "2026-03-14 00:00:00") → "Mar 14, 2026". */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${MONTH_NAMES[m - 1]} ${d}, ${y}`;
}

/** "2026-03" → "Mar 2026", or "Mar" with `short`. */
export function formatMonth(ym: string, short = false): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  return short ? MONTH_NAMES[m - 1] : `${MONTH_NAMES[m - 1]} ${y}`;
}

export function monthName(month: number): string {
  return MONTH_NAMES[month - 1] ?? String(month);
}

/** Net of an expense row: positive = spending, negative = income/refund. */
export function netAmount(debit: number | string | null, credit: number | string | null): number {
  return (Number(debit) || 0) - (Number(credit) || 0);
}
