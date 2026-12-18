"use client";

import Button from "@/components/ui/Button";
import Field, { inputClass } from "@/components/ui/Field";
import { EMPTY_FILTERS } from "@/lib/expenseFilters";
import { useLookup } from "@/lib/lookups";
import { addMonths, monthBounds, todayIso, yearBounds } from "@/lib/period";
import type { ExpenseFilters } from "@/types/expense";
import { useState } from "react";

interface Props {
  onApply: (filters: ExpenseFilters) => void;
  initialValues?: ExpenseFilters;
  onExportPdf?: () => void;
  exporting?: boolean;
  /** Years that have data, newest first, for the quick year picks. */
  years?: string[];
}

const monthOf = (dateStr: string): string => (dateStr ? dateStr.slice(0, 7) : "");

// Shows the shared month only when From/To agree, so it reflects manual date edits too.
function deriveMonth(dateFrom: string, dateTo: string): string {
  const mFrom = monthOf(dateFrom);
  const mTo = monthOf(dateTo);
  if (mFrom && mTo) return mFrom === mTo ? mFrom : "";
  return mFrom || mTo;
}

function presets(years: string[]) {
  const today = todayIso();
  const thisMonth = today.slice(0, 7);
  const thisYear = today.slice(0, 4);
  const lastYear = String(Number(thisYear) - 1);
  const list = [
    { label: "This month", ...monthBounds(thisMonth) },
    { label: "Last month", ...monthBounds(addMonths(thisMonth, -1)) },
    { label: "This year", from: `${thisYear}-01-01`, to: today },
    { label: "Last year", ...yearBounds(lastYear) },
  ];
  for (const y of years) {
    if (y !== thisYear && y !== lastYear) list.push({ label: y, ...yearBounds(y) });
  }
  return list;
}

/** Filters for the expense list. The common ones show; the rest sit behind "More filters". */
export default function FilterBar({ onApply, initialValues, onExportPdf, exporting, years = [] }: Props) {
  const [draft, setDraft] = useState<ExpenseFilters>(initialValues ?? EMPTY_FILTERS);
  const initialMore = Boolean(
    initialValues &&
      (initialValues.property_id ||
        initialValues.vehicle_id ||
        initialValues.comments ||
        initialValues.amount_min ||
        initialValues.amount_max ||
        initialValues.uncategorized ||
        initialValues.overridden_only)
  );
  const [showMore, setShowMore] = useState(initialMore);
  const banks = useLookup("banks");
  const categories = useLookup("categories").map((c) => c.name);
  const properties = useLookup("rental-properties");
  const vehicles = useLookup("vehicles");

  const set =
    (field: keyof ExpenseFilters) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setDraft((prev) => ({ ...prev, [field]: e.target.value }));

  const monthValue = deriveMonth(draft.date_from, draft.date_to);

  const applyDates = (from: string, to: string) => {
    const next = { ...draft, date_from: from, date_to: to };
    setDraft(next);
    onApply(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApply(draft);
  };

  const handleClear = () => {
    const cleared = { ...EMPTY_FILTERS, sort: draft.sort, order: draft.order };
    setDraft(cleared);
    onApply(cleared);
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-lg border border-gray-200 bg-white p-4 shadow-xs print:hidden" aria-label="Filter expenses">
      {/* Period presets: one click applies */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-gray-700">Period</span>
        {presets(years).map((p) => {
          const active = draft.date_from === p.from && draft.date_to === p.to;
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={active}
              onClick={() => applyDates(p.from, p.to)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                active ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 bg-white text-gray-700 hover:border-blue-400"
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Description" className="lg:col-span-2">
          <input type="search" value={draft.description} onChange={set("description")} placeholder="Search description…" className={inputClass} />
        </Field>
        <Field label="Category">
          <select value={draft.category} onChange={set("category")} className={inputClass}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            {!categories.includes("Other") && <option value="Other">Other</option>}
          </select>
        </Field>
        <Field label="Bank">
          <select value={draft.bank} onChange={set("bank")} className={inputClass}>
            <option value="">All banks</option>
            {banks.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Month">
          <input
            type="month"
            value={monthValue}
            onChange={(e) => {
              const month = e.target.value;
              const b = month ? monthBounds(month) : { from: "", to: "" };
              setDraft((prev) => ({ ...prev, date_from: b.from, date_to: b.to }));
            }}
            className={inputClass}
          />
        </Field>
        <Field label="From">
          <input type="date" value={draft.date_from} onChange={set("date_from")} className={inputClass} />
        </Field>
        <Field label="To">
          <input type="date" value={draft.date_to} onChange={set("date_to")} className={inputClass} />
        </Field>
      </div>

      {showMore && (
        <div id="more-filters" className="mt-4 grid grid-cols-1 gap-4 border-t border-gray-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Property">
            <select value={draft.property_id} onChange={set("property_id")} className={inputClass}>
              <option value="">All properties</option>
              {properties.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.alias}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vehicle">
            <select value={draft.vehicle_id} onChange={set("vehicle_id")} className={inputClass}>
              <option value="">All vehicles</option>
              {vehicles.map((v) => (
                <option key={v.id} value={String(v.id)}>
                  {v.alias}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Amount from" hint="Net amount; refunds are negative">
            <input type="number" inputMode="decimal" step="0.01" value={draft.amount_min} onChange={set("amount_min")} placeholder="e.g. 100" className={inputClass} />
          </Field>
          <Field label="Amount to">
            <input type="number" inputMode="decimal" step="0.01" value={draft.amount_max} onChange={set("amount_max")} placeholder="e.g. 500" className={inputClass} />
          </Field>
          <Field label="Comments" className="lg:col-span-2">
            <input type="search" value={draft.comments} onChange={set("comments")} placeholder="Search comments…" className={inputClass} />
          </Field>
          <div className="flex flex-col justify-end gap-2 lg:col-span-2">
            <label className="flex items-center gap-2 text-sm text-gray-800">
              <input
                type="checkbox"
                checked={draft.uncategorized}
                onChange={(e) => setDraft((prev) => ({ ...prev, uncategorized: e.target.checked }))}
                className="h-4 w-4 rounded-sm border-gray-300 accent-blue-600"
              />
              Uncategorized only (no category or “Other”)
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-800">
              <input
                type="checkbox"
                checked={draft.overridden_only}
                onChange={(e) => setDraft((prev) => ({ ...prev, overridden_only: e.target.checked }))}
                className="h-4 w-4 rounded-sm border-gray-300 accent-blue-600"
              />
              Manually edited only
            </label>
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          aria-expanded={showMore}
          aria-controls="more-filters"
          className="text-sm font-medium text-blue-700 hover:underline"
        >
          {showMore ? "Fewer filters" : "More filters"}
        </button>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={handleClear}>
            Clear all
          </Button>
          {onExportPdf && (
            <Button onClick={onExportPdf} disabled={exporting}>
              {exporting ? "Exporting…" : "Export PDF"}
            </Button>
          )}
          <Button type="submit" variant="primary">
            Apply filters
          </Button>
        </div>
      </div>
    </form>
  );
}
