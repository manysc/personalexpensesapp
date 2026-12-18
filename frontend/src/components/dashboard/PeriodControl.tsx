"use client";

import SegmentedControl from "@/components/ui/SegmentedControl";
import { formatMonth } from "@/lib/format";
import { addMonths, monthRange, type Period, type PeriodKind } from "@/lib/period";
import { useState } from "react";

interface Props {
  period: Period;
  onChange: (p: Period) => void;
  /** Years with data, ascending. */
  years: string[];
  first: string;
  latest: string;
  businessLabels?: boolean;
}

const selectClass =
  "rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm font-medium text-gray-800 focus:outline-hidden focus:ring-2 focus:ring-blue-400";

/**
 * One row that scopes the whole dashboard: presets first (This year, Last 12 months, All time),
 * then a month or a year picker, then a custom month range.
 */
export default function PeriodControl({ period, onChange, years, first, latest, businessLabels }: Props) {
  const [customOpen, setCustomOpen] = useState(period.kind === "custom");
  const [customFrom, setCustomFrom] = useState(period.from ?? addMonths(latest, -11));
  const [customTo, setCustomTo] = useState(period.to ?? latest);

  const months = monthRange(first, latest).reverse();
  const presetValue: PeriodKind | null = ["ytd", "12m", "all"].includes(period.kind) ? period.kind : null;

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden" role="group" aria-label="Dashboard period">
      <SegmentedControl<PeriodKind>
        label="Period"
        value={presetValue}
        onChange={(kind) => {
          setCustomOpen(false);
          onChange({ kind });
        }}
        options={[
          { value: "ytd", label: businessLabels ? "This tax year" : "This year" },
          { value: "12m", label: "Last 12 months" },
          { value: "all", label: "All time" },
        ]}
      />
      <label className="sr-only" htmlFor="period-year">
        Year
      </label>
      <select
        id="period-year"
        value={period.kind === "year" ? period.value : ""}
        onChange={(e) => {
          setCustomOpen(false);
          if (e.target.value) onChange({ kind: "year", value: e.target.value });
        }}
        className={`${selectClass} ${period.kind === "year" ? "border-blue-600 ring-1 ring-blue-600" : ""}`}
      >
        <option value="">{businessLabels ? "Tax year…" : "Year…"}</option>
        {[...years].reverse().map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="period-month">
        Month
      </label>
      <select
        id="period-month"
        value={period.kind === "month" ? period.value : ""}
        onChange={(e) => {
          setCustomOpen(false);
          if (e.target.value) onChange({ kind: "month", value: e.target.value });
        }}
        className={`${selectClass} ${period.kind === "month" ? "border-blue-600 ring-1 ring-blue-600" : ""}`}
      >
        <option value="">Month…</option>
        {months.map((m) => (
          <option key={m} value={m}>
            {formatMonth(m)}
          </option>
        ))}
      </select>
      <button
        type="button"
        aria-expanded={customOpen}
        onClick={() => setCustomOpen((v) => !v)}
        className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
          period.kind === "custom" ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 bg-white text-gray-800 hover:bg-gray-50"
        }`}
      >
        Custom…
      </button>
      {customOpen && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (customFrom && customTo) onChange({ kind: "custom", from: customFrom <= customTo ? customFrom : customTo, to: customFrom <= customTo ? customTo : customFrom });
          }}
        >
          <label className="text-sm text-gray-700" htmlFor="period-from">
            From
          </label>
          <input id="period-from" type="month" min={first} max={latest} value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className={selectClass} />
          <label className="text-sm text-gray-700" htmlFor="period-to">
            to
          </label>
          <input id="period-to" type="month" min={first} max={latest} value={customTo} onChange={(e) => setCustomTo(e.target.value)} className={selectClass} />
          <button type="submit" className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
            Apply
          </button>
        </form>
      )}
    </div>
  );
}
