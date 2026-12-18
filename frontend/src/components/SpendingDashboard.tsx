"use client";

import ActionList from "@/components/ActionList";
import CashFlowChart from "@/components/dashboard/CashFlowChart";
import CategoryHeatmap, { heatmapHref } from "@/components/dashboard/CategoryHeatmap";
import CategoryMovers from "@/components/dashboard/CategoryMovers";
import CommentsList, { type CommentedExpense } from "@/components/dashboard/CommentsList";
import MonthlyStackedChart from "@/components/dashboard/MonthlyStackedChart";
import MonthlySummaryTable from "@/components/dashboard/MonthlySummaryTable";
import PeriodControl from "@/components/dashboard/PeriodControl";
import { NoiByYearChart, PropertyTable } from "@/components/dashboard/PropertyPerformance";
import TopTransactions from "@/components/dashboard/TopTransactions";
import YearOverYearChart from "@/components/dashboard/YearOverYearChart";
import YearSummaryTable from "@/components/dashboard/YearSummaryTable";
import Button from "@/components/ui/Button";
import StatCard from "@/components/ui/StatCard";
import { ErrorState, LoadingState } from "@/components/ui/States";
import { MUTED, assignCategoryColors } from "@/lib/categoryColors";
import {
  UNASSIGNED_PROPERTY,
  chartMonths,
  completeMonths,
  kindLookup,
  propertyFigures,
  ratio,
  readCoverage,
  scopeRows,
  spanMonths,
  spendingByCategory,
  sumMonths,
  totalsByMonth,
  yearOverYear,
  type DashboardScope,
  type PropertyFigures,
} from "@/lib/dashboard";
import { formatDate, formatMoney, formatMonth, formatPercent, monthName } from "@/lib/format";
import { useLookup } from "@/lib/lookups";
import { addMonths, monthRange, parsePeriod, periodLabel, periodSpan, serializePeriod, spanToDates, todayIso, yearBounds, type Period } from "@/lib/period";
import type { ActionItem, CategoryKind, CoverageResponse, ExpenseListResponse, SummaryItem } from "@/types/expense";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

export { isBusiness } from "@/lib/dashboard";
export type { DashboardScope } from "@/lib/dashboard";

// Unpaid rent belongs to the rentals; utility changes and statement follow-ups to Home.
const isBusinessActionItem = (item: ActionItem) => item.type === "rent_unpaid";
const isHomeActionItem = (item: ActionItem) => !isBusinessActionItem(item);

/** Home is personal spending; Business is the rental properties. */
export default function SpendingDashboard({ title, scope }: { title: string; scope: DashboardScope }) {
  // useSearchParams() needs a Suspense boundary for `next build` to prerender the page.
  return (
    <Suspense fallback={<LoadingState />}>
      <Dashboard title={title} scope={scope} />
    </Suspense>
  );
}

const splitList = (v: string | null) => (v ? v.split(",").map(decodeURIComponent).filter(Boolean) : []);
const joinList = (items: string[]) => items.map(encodeURIComponent).join(",");
const sumF = (list: PropertyFigures[], key: "collected" | "expenses" | "noi") => list.reduce((s, f) => s + f[key], 0);

function Dashboard({ title, scope }: { title: string; scope: DashboardScope }) {
  const business = scope === "business";
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // ---- URL state: period, category and property chips, transfers toggle
  const period = parsePeriod(searchParams.get("period"), searchParams.get("from"), searchParams.get("to"));
  const selectedCategories = splitList(searchParams.get("cats"));
  const selectedProperties = splitList(searchParams.get("props"));
  const includeTransfers = searchParams.get("transfers") === "1";

  const updateUrl = useCallback(
    (changes: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(changes)) {
        if (v == null || v === "") params.delete(k);
        else params.set(k, v);
      }
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [router, pathname, searchParams]
  );

  const setPeriod = (p: Period) => updateUrl({ period: null, from: null, to: null, ...serializePeriod(p) });
  const selectMonth = (ym: string) => setPeriod({ kind: "month", value: ym });

  // ---- Data: all-time summary and coverage, once per load (periods switch without refetching)
  const [reloadKey, setReloadKey] = useState(0);
  const [summary, setSummary] = useState<{ key: number; rows: SummaryItem[]; coverage: CoverageResponse | null; error: string | null } | null>(null);
  const loading = summary?.key !== reloadKey;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/expenses/summary").then((r) => {
        if (!r.ok) throw new Error(`Error ${r.status}: ${r.statusText}`);
        return r.json() as Promise<SummaryItem[]>;
      }),
      fetch("/api/expenses/coverage")
        .then((r) => (r.ok ? (r.json() as Promise<CoverageResponse>) : null))
        .catch(() => null),
    ])
      .then(([rows, coverage]) => {
        if (!cancelled) setSummary({ key: reloadKey, rows, coverage, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) setSummary({ key: reloadKey, rows: [], coverage: null, error: err instanceof Error ? err.message : "Failed to load summary" });
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const categoriesList = useLookup("categories");
  const properties = useLookup("rental-properties");
  const kindOf = kindLookup(categoriesList);

  // ---- Period and comparison
  const today = todayIso();
  const cov = readCoverage(summary?.coverage ?? null, today);
  const span = periodSpan(period, cov.latest, cov.first);
  const months = spanMonths(span);
  const { from: dateFrom, to: dateTo } = spanToDates(span);
  const cmp = yearOverYear(span, cov, (m) => formatMonth(m));
  const complete = completeMonths(span, cov);
  const label = periodLabel(period, span, (m) => formatMonth(m));

  // ---- Per-period fetches: notes, uncategorized count
  const periodKey = `${dateFrom}|${dateTo}`;
  const [comments, setComments] = useState<{ key: string; items: CommentedExpense[] } | null>(null);
  const [uncategorized, setUncategorized] = useState<{ key: string; count: number | null } | null>(null);
  const [actionItems, setActionItems] = useState<ActionItem[] | null>(null);
  const ready = !loading;

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const params = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
    fetch(`/api/expenses/comments?${params}`)
      .then((r) => (r.ok ? (r.json() as Promise<CommentedExpense[]>) : []))
      .then((items) => {
        if (!cancelled) setComments({ key: periodKey, items: items.filter((c) => (c.property_id != null || c.category === "Real State") === business) });
      })
      .catch(() => {
        if (!cancelled) setComments({ key: periodKey, items: [] });
      });
    if (!business) {
      fetch(`/api/expenses?${params}&uncategorized=true&limit=1`)
        .then((r) => (r.ok ? (r.json() as Promise<ExpenseListResponse>) : null))
        .then((d) => {
          if (!cancelled) setUncategorized({ key: periodKey, count: d?.total ?? null });
        })
        .catch(() => {
          if (!cancelled) setUncategorized({ key: periodKey, count: null });
        });
    }
    return () => {
      cancelled = true;
    };
  }, [ready, periodKey, dateFrom, dateTo, business]);

  if (loading && !summary) return <LoadingState />;
  if (summary?.error)
    return <ErrorState message={`Couldn’t load the dashboard (${summary.error}). Is the backend running?`} onRetry={() => setReloadKey((k) => k + 1)} />;
  if ((summary?.rows.length ?? 0) === 0) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
        <div className="rounded-lg border border-dashed border-gray-300 bg-white p-10 text-center">
          <p className="text-sm font-medium text-gray-900">No transactions yet</p>
          <p className="mt-1 text-sm text-gray-600">Upload your first bank statements and run an import to see your dashboard.</p>
          <Link href="/import" className="mt-3 inline-block text-sm font-medium text-blue-700 hover:underline">
            Go to Import →
          </Link>
        </div>
      </div>
    );
  }

  // ---- Rows: scope → property chips (KPIs too) → category chips (charts and tables)
  // Amortized expenses also spread into months after the data ends; dashboards show what happened, so stop at the latest month.
  const scoped = scopeRows(summary?.rows ?? [], scope).filter((r) => r.month <= cov.latest);
  const propertyOptions = business
    ? [...new Set(scoped.map((r) => r.property ?? UNASSIGNED_PROPERTY))].sort((a, b) =>
        a === UNASSIGNED_PROPERTY ? 1 : b === UNASSIGNED_PROPERTY ? -1 : a.localeCompare(b)
      )
    : [];
  const kpiRows = selectedProperties.length ? scoped.filter((r) => selectedProperties.includes(r.property ?? UNASSIGNED_PROPERTY)) : scoped;
  const chartRows = selectedCategories.length ? kpiRows.filter((r) => selectedCategories.includes(r.category)) : kpiRows;

  const totals = totalsByMonth(kpiRows, kindOf);
  const chartTotals = totalsByMonth(chartRows, kindOf);
  const spanSet = new Set(months);
  const periodTotals = sumMonths(totals, months);
  const cmpCur = sumMonths(totals, cmp.current);
  const cmpPrev = sumMonths(totals, cmp.previous);
  const delta = (cur: number, prev: number, upIsGood: boolean) => ({
    ratio: cmp.available ? ratio(cur, prev) : null,
    versus: cmp.label,
    upIsGood,
    previous: { value: prev, current: cur, label: formatMoney(prev, { whole: true, signed: true }) },
  });
  const trendMonths = monthRange(addMonths(span.to, -11), span.to).filter((m) => m >= cov.first);

  // Stable colors: the 7 biggest categories of all time get a hue each, whatever the filters.
  const allTimeWeight = new Map<string, number>();
  for (const r of scoped) if (kindOf(r.category) === "expense") allTimeWeight.set(r.category, (allTimeWeight.get(r.category) ?? 0) + Math.abs(r.total));
  const colors = assignCategoryColors(allTimeWeight);

  const kindOrder: Record<CategoryKind, number> = { expense: 0, income: 1, transfer: 2 };
  const categoryOptions = [...new Set(scoped.filter((r) => spanSet.has(r.month)).map((r) => r.category))].sort(
    (a, b) => kindOrder[kindOf(a)] - kindOrder[kindOf(b)] || a.localeCompare(b)
  );
  const toggleList = (list: string[], item: string) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  const expensesHref = (extra: Record<string, string>) => `/expenses?${new URLSearchParams({ date_from: dateFrom, date_to: dateTo, ...extra })}`;
  const yearHref = (c: string, y: string) => `/expenses?${new URLSearchParams({ category: c, date_from: yearBounds(y).from, date_to: yearBounds(y).to })}`;
  const latestYear = cov.latest.slice(0, 4);
  const isCurrentYear = (period.kind === "ytd" || (period.kind === "year" && period.value === latestYear)) && latestYear === today.slice(0, 4);
  const inProgress = months.filter((m) => cov.partial.has(m));
  const scopeNote = selectedCategories.length ? ` · ${selectedCategories.join(", ")}` : "";

  // ---- Charts' months
  const timeMonths = chartMonths(span, cov.first);
  const heatMonths = (months.length >= 6 ? months.slice(-36) : monthRange(addMonths(span.to, -23), span.to)).filter((m) => m >= cov.first);
  const tableCategories = (selectedCategories.length ? selectedCategories : categoryOptions).filter((c) => categoryOptions.includes(c));
  const periodRows = chartRows.filter((r) => spanSet.has(r.month));

  const byCategoryMonth = (rows: SummaryItem[], keep: (kind: CategoryKind) => boolean) => {
    const out = new Map<string, Map<string, number>>();
    for (const r of rows) {
      if (!keep(kindOf(r.category))) continue;
      if (!out.has(r.category)) out.set(r.category, new Map());
      const m = out.get(r.category)!;
      m.set(r.month, (m.get(r.month) ?? 0) + r.total);
    }
    return out;
  };

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900">{title}</h1>
        <p className="mt-1 text-sm text-gray-600">
          {label}
          {cov.lastDate && (
            <>
              {" "}
              · Data through {formatDate(cov.lastDate)}
              {inProgress.length > 0 && ` · ${inProgress.map((m) => monthName(Number(m.slice(5, 7)))).join(", ")} still coming in`}
            </>
          )}
        </p>
      </div>
      <Button onClick={() => window.print()} className="print:hidden">
        Print / save as PDF
      </Button>
    </div>
  );

  const chips = (
    <div className="space-y-3 rounded-lg border border-gray-200 bg-white p-4 shadow-xs print:hidden">
      {business && propertyOptions.length > 0 && (
        <ChipRow
          label="Properties"
          note="filters everything below, key figures included"
          options={propertyOptions.map((p) => ({ value: p, label: p === UNASSIGNED_PROPERTY ? "Not linked to a property" : p }))}
          selected={selectedProperties}
          onToggle={(p) => updateUrl({ props: joinList(toggleList(selectedProperties, p)) || null })}
          onAll={() => updateUrl({ props: null })}
        />
      )}
      <ChipRow
        label="Categories"
        note="filters the charts and tables below"
        options={categoryOptions.map((c) => ({ value: c, label: c, color: colors.get(c) ?? MUTED, kind: kindOf(c) }))}
        selected={selectedCategories}
        onToggle={(c) => updateUrl({ cats: joinList(toggleList(selectedCategories, c)) || null })}
        onAll={() => updateUrl({ cats: null })}
      />
    </div>
  );

  if (!business) {
    // ---------------------------------------------------------------- Home
    const avgComplete = complete.length ? sumMonths(totals, complete).spending / complete.length : null;
    const lastYear = String(Number(latestYear) - 1);
    const lastYearMonths = monthRange(`${lastYear}-01`, `${lastYear}-12`);
    const lastYearComplete = lastYearMonths.every((m) => cov.monthsWithData.has(m) && !cov.partial.has(m));
    const lastYearSpending = sumMonths(totals, lastYearMonths).spending;
    const prior12 = monthRange(addMonths(span.from, -12), addMonths(span.from, -1)).filter((m) => cov.monthsWithData.has(m) && !cov.partial.has(m));
    const prior12Avg = prior12.length ? sumMonths(totals, prior12).spending / prior12.length : null;
    const net = periodTotals.income - periodTotals.spending;
    const savingsRate = periodTotals.income > 0 ? net / periodTotals.income : null;
    const openItems = actionItems?.length ?? null;
    const uncategorizedCount = uncategorized?.key === periodKey ? uncategorized.count : null;

    const spendingValues = new Map([...chartTotals.entries()].map(([m, t]) => [m, t.spending]));
    const incomeByMonth = new Map([...totals.entries()].map(([m, t]) => [m, t.income]));
    const spendByMonth = new Map([...totals.entries()].map(([m, t]) => [m, t.spending]));
    const stackKinds = (k: CategoryKind) => k === "expense" || (includeTransfers && k === "transfer");

    return (
      <div className="space-y-6">
        {header}
        <PeriodControl period={period} onChange={setPeriod} years={cov.years} first={cov.first} latest={cov.latest} />

        <section aria-label="Key figures" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard
            label="Spending"
            value={formatMoney(periodTotals.spending, { whole: true })}
            delta={delta(cmpCur.spending, cmpPrev.spending, false)}
            trend={trendMonths.map((m) => totals.get(m)?.spending ?? 0)}
            href={expensesHref({ kind: "expense", sort: "amount" })}
            hrefLabel="Largest first"
          />
          <StatCard
            label="Income"
            value={formatMoney(periodTotals.income, { whole: true })}
            delta={delta(cmpCur.income, cmpPrev.income, true)}
            trend={trendMonths.map((m) => totals.get(m)?.income ?? 0)}
          />
          <StatCard
            label="Net cash flow"
            value={formatMoney(net, { whole: true, signed: true })}
            detail={<>Savings rate {savingsRate == null ? "—" : formatPercent(savingsRate)}</>}
            delta={delta(cmpCur.income - cmpCur.spending, cmpPrev.income - cmpPrev.spending, true)}
          />
          {isCurrentYear && avgComplete != null ? (
            <StatCard
              label="Projected year-end spending"
              value={formatMoney(avgComplete * 12, { whole: true })}
              detail={
                <>
                  Avg {formatMoney(avgComplete, { whole: true })} a month over {complete.length} complete month{complete.length === 1 ? "" : "s"}
                </>
              }
              delta={lastYearComplete ? { ratio: ratio(avgComplete * 12, lastYearSpending), versus: `vs ${lastYear} total`, upIsGood: false } : undefined}
            />
          ) : months.length === 1 ? (
            <StatCard
              label="12-month average"
              value={prior12Avg == null ? "—" : formatMoney(prior12Avg, { whole: true })}
              detail={
                prior12Avg != null && prior12Avg > 0 ? (
                  <>
                    {formatMonth(span.from, true)} is {formatPercent(Math.abs(periodTotals.spending / prior12Avg - 1))}{" "}
                    {periodTotals.spending >= prior12Avg ? "above" : "below"} the average of the 12 months before
                  </>
                ) : undefined
              }
            />
          ) : (
            <StatCard
              label="Average per month"
              value={avgComplete == null ? "—" : formatMoney(avgComplete, { whole: true })}
              detail={
                <>
                  Over {complete.length} complete month{complete.length === 1 ? "" : "s"}
                </>
              }
              delta={
                avgComplete != null && cmp.previous.length
                  ? { ratio: cmp.available ? ratio(avgComplete, cmpPrev.spending / cmp.previous.length) : null, versus: cmp.label, upIsGood: false }
                  : undefined
              }
            />
          )}
          <StatCard
            label="Needs attention"
            value={openItems == null && uncategorizedCount == null ? "—" : String((openItems ?? 0) + (uncategorizedCount ?? 0))}
            detail={
              <span className="flex flex-col gap-0.5 text-sm">
                <a href="#actions" className="text-blue-700 hover:underline">
                  {openItems ?? "—"} action item{openItems === 1 ? "" : "s"}
                </a>
                <Link href={expensesHref({ uncategorized: "true" })} className="text-blue-700 hover:underline">
                  {uncategorizedCount ?? "—"} uncategorized in this period
                </Link>
              </span>
            }
          />
        </section>

        <ActionList include={isHomeActionItem} onItems={setActionItems} />
        {chips}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <YearOverYearChart
            title={`Spending, year over year${scopeNote}`}
            subtitle="One line per year; click a month to open it"
            values={spendingValues}
            years={cov.years.filter((y) => [...cov.monthsWithData].filter((m) => m.startsWith(y)).length >= 2)}
            partial={cov.partial}
            onSelectMonth={selectMonth}
          />
          <CashFlowChart
            title="Cash flow"
            subtitle={
              timeMonths.length > months.length
                ? `The 12 months to ${formatMonth(span.to)}; the selected month is highlighted`
                : "Income vs spending; the line is what’s left over"
            }
            months={timeMonths}
            inflow={incomeByMonth}
            outflow={spendByMonth}
            inLabel="Income"
            outLabel="Spending"
            netLabel="Net"
            rateLabel="Savings rate"
            partial={cov.partial}
            highlight={timeMonths.length > months.length ? spanSet : undefined}
            onSelectMonth={selectMonth}
          />
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <CategoryMovers
            title={`Where the money went${scopeNote}`}
            subtitle={label}
            current={spendingByCategory(chartRows, spanSet, kindOf)}
            compareCurrent={spendingByCategory(chartRows, new Set(cmp.current), kindOf)}
            previous={cmp.available ? spendingByCategory(chartRows, new Set(cmp.previous), kindOf) : undefined}
            versus={cmp.label}
            hrefFor={(c) => expensesHref({ category: c })}
          />
          <TopTransactions scope={scope} from={dateFrom} to={dateTo} />
        </div>

        <CategoryHeatmap
          title={`Spending by category and month${scopeNote}`}
          subtitle={heatMonths.length ? `${formatMonth(heatMonths[0])} – ${formatMonth(heatMonths[heatMonths.length - 1])}` : undefined}
          months={heatMonths}
          values={byCategoryMonth(chartRows, (k) => k === "expense")}
          partial={cov.partial}
          hrefFor={heatmapHref}
        />

        {timeMonths.length <= 13 && (
          <MonthlyStackedChart
            title={`Monthly spending by category${scopeNote}`}
            subtitle={includeTransfers ? "Spending plus transfers between your accounts" : "Spending only: income and transfers are left out"}
            months={timeMonths}
            values={byCategoryMonth(chartRows, stackKinds)}
            colors={colors}
            partial={cov.partial}
            onSelectMonth={selectMonth}
            actions={
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={includeTransfers}
                  onChange={(e) => updateUrl({ transfers: e.target.checked ? "1" : null })}
                  className="accent-blue-600"
                />
                Include transfers
              </label>
            }
          />
        )}

        <YearSummaryTable
          title={`Year by year${scopeNote}`}
          subtitle="Totals per year, with a like-for-like change for the latest year"
          rows={chartRows}
          kindOf={kindOf}
          coverage={cov}
          incomeLabel="Income"
          hrefFor={yearHref}
        />

        <MonthlySummaryTable title="Monthly summary" subtitle={label} rows={periodRows} months={months} categories={tableCategories} kindOf={kindOf} partial={cov.partial} />

        <CommentsList comments={comments?.items ?? []} loading={comments?.key !== periodKey} />
      </div>
    );
  }

  // ---------------------------------------------------------------- Business
  const completeFigures = propertyFigures(kpiRows, complete, kindOf, properties);
  const figures = propertyFigures(kpiRows, months, kindOf, properties)
    .filter((f) => !selectedProperties.length || selectedProperties.includes(f.property))
    .map((f) => {
      const c = completeFigures.find((x) => x.property === f.property);
      return { ...f, expected: c?.expected ?? null, collectedForRate: c?.collected ?? 0 };
    });
  const curFigures = propertyFigures(kpiRows, cmp.current, kindOf, []);
  const prevFigures = propertyFigures(kpiRows, cmp.previous, kindOf, []);
  const collected = sumF(figures, "collected");
  const costs = sumF(figures, "expenses");
  const noi = sumF(figures, "noi");
  const expected = figures.some((f) => f.expected != null) ? figures.reduce((s, f) => s + (f.expected ?? 0), 0) : null;
  const collectedForRate = figures.filter((f) => f.expected != null).reduce((s, f) => s + (f.collectedForRate ?? 0), 0);
  const unpaid = actionItems?.length ?? null;
  const priorNoi = cmp.available ? new Map(prevFigures.map((f) => [f.property, f.noi])) : undefined;

  // Rent in and costs out per month, for the cash-flow chart and the sparkline.
  const rentByMonth = new Map<string, number>();
  const costByMonth = new Map<string, number>();
  for (const m of new Set(kpiRows.map((r) => r.month))) {
    const f = propertyFigures(kpiRows, [m], kindOf, []);
    rentByMonth.set(m, sumF(f, "collected"));
    costByMonth.set(m, sumF(f, "expenses"));
  }

  // NOI per property per year (latest 3 years), noting partial years.
  const noiByYear = new Map<string, Map<string, number>>();
  const yearNotes = new Map<string, string | null>();
  for (const y of cov.years.slice(-3)) {
    const yMonths = [...cov.monthsWithData].filter((m) => m.startsWith(y)).sort();
    noiByYear.set(y, new Map(propertyFigures(kpiRows, yMonths, kindOf, []).map((f) => [f.property, f.noi])));
    const a = Number(yMonths[0]?.slice(5, 7) ?? 1);
    const b = Number(yMonths[yMonths.length - 1]?.slice(5, 7) ?? 12);
    yearNotes.set(y, yMonths.length === 12 ? null : a === b ? `${monthName(a)} only` : `${monthName(a)}–${monthName(b)}`);
  }

  // Costs by category: spending categories net of refunds, plus the debits of income
  // categories (mortgage and HOA are under Real State).
  const costsByCategory = (set: Set<string>) => {
    const out = new Map<string, number>();
    for (const r of chartRows) {
      if (!set.has(r.month)) continue;
      const kind = kindOf(r.category);
      if (kind === "transfer") continue;
      const v = kind === "income" ? (r.debits ?? Math.max(r.total, 0)) : r.total;
      out.set(r.category, (out.get(r.category) ?? 0) + v);
    }
    return new Map([...out.entries()].sort((a, b) => b[1] - a[1]));
  };

  return (
    <div className="space-y-6">
      {header}
      <PeriodControl period={period} onChange={setPeriod} years={cov.years} first={cov.first} latest={cov.latest} businessLabels />

      <section aria-label="Key figures" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Rent collected"
          value={formatMoney(collected, { whole: true })}
          delta={delta(sumF(curFigures, "collected"), sumF(prevFigures, "collected"), true)}
          trend={trendMonths.map((m) => rentByMonth.get(m) ?? 0)}
        />
        <StatCard
          label="Collection rate"
          value={expected && expected > 0 ? formatPercent(collectedForRate / expected) : "—"}
          detail={
            expected != null ? (
              <>
                {formatMoney(collectedForRate, { whole: true })} of {formatMoney(expected, { whole: true })} expected over {complete.length} complete month
                {complete.length === 1 ? "" : "s"}
              </>
            ) : (
              <Link href="/rentals" className="text-blue-700 hover:underline">
                Set each property’s monthly rent
              </Link>
            )
          }
        />
        <StatCard label="Property costs" value={formatMoney(costs, { whole: true })} delta={delta(sumF(curFigures, "expenses"), sumF(prevFigures, "expenses"), false)} />
        <StatCard
          label="Net operating income"
          value={formatMoney(noi, { whole: true, signed: true })}
          detail={collected > 0 ? <>Margin {formatPercent(noi / collected)} of rent</> : undefined}
          delta={delta(sumF(curFigures, "noi"), sumF(prevFigures, "noi"), true)}
        />
        <StatCard
          label="Unpaid rent"
          value={unpaid == null ? "—" : String(unpaid)}
          detail={
            <a href="#actions" className="text-blue-700 hover:underline">
              {unpaid ? "See the action items" : "Nothing overdue this month"}
            </a>
          }
        />
      </section>

      <ActionList include={isBusinessActionItem} onItems={setActionItems} />
      {chips}

      <PropertyTable figures={figures} priorNoi={priorNoi} priorLabel={cmp.label} from={dateFrom} to={dateTo} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <CashFlowChart
          title="Rent vs costs"
          subtitle={
            timeMonths.length > months.length ? `The 12 months to ${formatMonth(span.to)}; the selected month is highlighted` : "The line is net operating income"
          }
          months={timeMonths}
          inflow={rentByMonth}
          outflow={costByMonth}
          inLabel="Rent collected"
          outLabel="Costs"
          netLabel="NOI"
          partial={cov.partial}
          highlight={timeMonths.length > months.length ? spanSet : undefined}
          onSelectMonth={selectMonth}
        />
        <NoiByYearChart noiByYear={noiByYear} yearNotes={yearNotes} />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <CategoryMovers
          title={`Property costs by category${scopeNote}`}
          subtitle={`${label} · Real State counts its costs (mortgage, HOA), not the rent`}
          current={costsByCategory(spanSet)}
          compareCurrent={costsByCategory(new Set(cmp.current))}
          previous={cmp.available ? costsByCategory(new Set(cmp.previous)) : undefined}
          versus={cmp.label}
          hrefFor={(c) => expensesHref({ category: c })}
        />
        <TopTransactions scope={scope} from={dateFrom} to={dateTo} />
      </div>

      <YearSummaryTable
        title={`Year by year${scopeNote}`}
        subtitle="Totals per tax year, with a like-for-like change for the latest year"
        rows={chartRows}
        kindOf={kindOf}
        coverage={cov}
        incomeLabel="Real State, net (rent − its costs)"
        hrefFor={yearHref}
      />

      <MonthlySummaryTable title="Monthly summary" subtitle={label} rows={periodRows} months={months} categories={tableCategories} kindOf={kindOf} partial={cov.partial} />

      <CommentsList comments={comments?.items ?? []} loading={comments?.key !== periodKey} />
    </div>
  );
}

function ChipRow({
  label,
  note,
  options,
  selected,
  onToggle,
  onAll,
}: {
  label: string;
  note: string;
  options: { value: string; label: string; color?: string; kind?: CategoryKind }[];
  selected: string[];
  onToggle: (value: string) => void;
  onAll: () => void;
}) {
  const all = selected.length === 0;
  return (
    <div role="group" aria-label={`Filter by ${label.toLowerCase()}`}>
      <p className="mb-2 text-xs font-medium text-gray-800">
        {label} <span className="font-normal text-gray-600">· {note}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={all}
          onClick={onAll}
          className={`rounded-full border px-3 py-1 text-xs font-medium ${
            all ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 bg-white text-gray-700 hover:border-blue-400"
          }`}
        >
          All
        </button>
        {options.map((o) => {
          const active = selected.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              aria-pressed={active}
              onClick={() => onToggle(o.value)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                active ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 bg-white text-gray-800 hover:border-gray-500"
              }`}
            >
              {o.color && <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: o.color }} />}
              {o.label}
              {o.kind && o.kind !== "expense" && <span className={active ? "text-gray-300" : "text-gray-600"}>· {o.kind}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
