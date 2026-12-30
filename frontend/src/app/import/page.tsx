"use client";

import { PageHeader } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { monthBounds } from "@/lib/period";
import type { CoverageResponse } from "@/types/expense";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const MONTHS = [
  "jan", "feb", "mar", "apr", "may", "jun",
  "jul", "aug", "sep", "oct", "nov", "dec",
];

const MONTH_LABELS: Record<string, string> = {
  jan: "Jan", feb: "Feb", mar: "Mar", apr: "Apr",
  may: "May", jun: "Jun", jul: "Jul", aug: "Aug",
  sep: "Sep", oct: "Oct", nov: "Nov", dec: "Dec",
};

const BANKS = [
  { key: "citi",       label: "Citi"        },
  { key: "wellsfargo", label: "Wells Fargo" },
  { key: "chase",      label: "Chase"       },
  { key: "banamex",    label: "Banamex"     },
  { key: "azteca",     label: "Banco Azteca" },
] as const;

type BankKey = (typeof BANKS)[number]["key"];
type MonthSet = Record<BankKey, Set<string>>;

interface StatementCheck {
  statement: string;
  complete: boolean;
  summary: string;
}

function emptyMonthSets(): MonthSet {
  return { citi: new Set(), wellsfargo: new Set(), chase: new Set(), banamex: new Set(), azteca: new Set() };
}

const CURRENT_YEAR = String(new Date().getFullYear());

export default function ImportPage() {
  const toast = useToast();
  const [year, setYear] = useState(CURRENT_YEAR);
  const [dataYears, setDataYears] = useState<string[]>([]);
  // What the last run or check covered, for the follow-up links under the output.
  const [lastRun, setLastRun] = useState<{ kind: "run" | "check"; from: string; to: string } | null>(null);
  const [selectedMonths, setSelectedMonths] = useState<MonthSet>(emptyMonthSets);
  const [availableFiles, setAvailableFiles] = useState<MonthSet>(emptyMonthSets);
  // Year that availableFiles was loaded for; the files are loading while it differs from `year`.
  const [filesYear, setFilesYear] = useState<string | null>(null);
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const [running, setRunning] = useState(false);
  const [checking, setChecking] = useState(false);
  const [output, setOutput] = useState<string | null>(null);
  const [hasError, setHasError] = useState(false);
  const busy = running || checking;
  const outputRef = useRef<HTMLPreElement>(null);
  const validYear = /^\d{4}$/.test(year);
  const loadingFiles = validYear && filesYear !== year;

  // Load available statement files whenever year changes
  useEffect(() => {
    if (!validYear) return;
    let cancelled = false;
    Promise.all(
      BANKS.map(async ({ key }) => {
        try {
          const res = await fetch(`/api/statements/${key}/${year}`);
          return [key, res.ok ? (await res.json() as string[]) : []] as const;
        } catch {
          return [key, [] as string[]] as const;
        }
      })
    ).then((results) => {
      if (cancelled) return;
      const files = emptyMonthSets();
      for (const [k, months] of results) files[k as BankKey] = new Set(months);
      setAvailableFiles(files);
      setFilesYear(year);
    });
    return () => { cancelled = true; };
  }, [year, validYear]);

  // Years that already have transactions, for the year picker.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/expenses/coverage")
      .then((r) => (r.ok ? (r.json() as Promise<CoverageResponse>) : null))
      .then((c) => {
        if (!cancelled && c) setDataYears(c.years.map((y) => y.year));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const yearOptions = Array.from(new Set([CURRENT_YEAR, String(Number(CURRENT_YEAR) - 1), ...dataYears])).sort().reverse();

  // Auto-scroll output
  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [output]);

  function toggleMonth(bank: BankKey, month: string) {
    setSelectedMonths((prev) => {
      const next = new Set(prev[bank]);
      if (next.has(month)) next.delete(month);
      else next.add(month);
      return { ...prev, [bank]: next };
    });
  }

  // Checking a bank selects the months that have a statement (there's nothing to import in the others).
  function toggleBank(bank: BankKey, checked: boolean) {
    setSelectedMonths((prev) => ({
      ...prev,
      [bank]: checked ? new Set(availableFiles[bank]) : new Set<string>(),
    }));
  }

  function selectAvailable(bank: BankKey) {
    setSelectedMonths((prev) => ({ ...prev, [bank]: new Set(availableFiles[bank]) }));
  }

  async function handleUpload(bank: BankKey, month: string, file: File) {
    const uploadKey = `${bank}-${month}`;
    setUploading((prev) => ({ ...prev, [uploadKey]: true }));
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch(`/api/statements/${bank}/${year}/${month}`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error(String(res.status));
      // Mark file as available and auto-select the month for the run
      setAvailableFiles((prev) => ({ ...prev, [bank]: new Set([...prev[bank], month]) }));
      setSelectedMonths((prev) => ({ ...prev, [bank]: new Set([...prev[bank], month]) }));
      toast.success(`Uploaded the ${BANKS.find((b) => b.key === bank)?.label} ${MONTH_LABELS[month]} ${year} statement. It’s selected for the next run.`);
    } catch (err) {
      toast.error(`Upload failed for ${BANKS.find((b) => b.key === bank)?.label} ${MONTH_LABELS[month]} ${year} (${String(err)}). Check that it’s a PDF and try again.`);
    } finally {
      setUploading((prev) => ({ ...prev, [uploadKey]: false }));
    }
  }

  async function handleRun() {
    setRunning(true);
    setOutput("");
    setHasError(false);
    const picked = BANKS.flatMap((b) => Array.from(selectedMonths[b.key])).map((m) => MONTHS.indexOf(m) + 1);
    const first = String(Math.min(...picked)).padStart(2, "0");
    const last = String(Math.max(...picked)).padStart(2, "0");
    setLastRun({ kind: "run", from: monthBounds(`${year}-${first}`).from, to: monthBounds(`${year}-${last}`).to });
    const body = {
      year,
      citi_months: Array.from(selectedMonths.citi),
      wellsfargo_months: Array.from(selectedMonths.wellsfargo),
      chase_months: Array.from(selectedMonths.chase),
      banamex_months: Array.from(selectedMonths.banamex),
      azteca_months: Array.from(selectedMonths.azteca),
    };
    try {
      const response = await fetch("/api/pipeline/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok || !response.body) {
        setOutput(`HTTP error: ${response.status}`);
        setHasError(true);
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        setOutput((prev) => (prev ?? "") + chunk);
        if (chunk.includes("ERROR:")) setHasError(true);
      }
    } catch (err) {
      setOutput(`Error: ${String(err)}`);
      setHasError(true);
    } finally {
      setRunning(false);
      window.dispatchEvent(new Event("action-items-changed"));
    }
  }

  // Re-read every uploaded statement of the year and compare it with its printed totals
  // and with the app; problems become Action Items on the dashboard.
  async function handleCheck() {
    setChecking(true);
    setOutput("");
    setHasError(false);
    setLastRun({ kind: "check", from: `${year}-01-01`, to: `${year}-12-31` });
    try {
      const res = await fetch(`/api/reconciliation/${year}`, { method: "POST" });
      if (!res.ok) {
        setOutput(`HTTP error: ${res.status}`);
        setHasError(true);
        return;
      }
      const checks = (await res.json()) as StatementCheck[];
      const incomplete = checks.filter((c) => !c.complete);
      const lines = checks.map((c) => (c.complete ? c.summary : `WARNING: ${c.summary}`));
      lines.push(
        "",
        incomplete.length === 0
          ? `All ${checks.length} statement(s) add up to their printed totals and are fully stored.`
          : `WARNING: ${incomplete.length} of ${checks.length} statement(s) need follow-up. See Action Items on Home.`,
      );
      setOutput(lines.join("\n"));
      if (checks.some((c) => c.summary.startsWith("ERROR:"))) setHasError(true);
    } catch (err) {
      setOutput(`Error: ${String(err)}`);
      setHasError(true);
    } finally {
      setChecking(false);
      window.dispatchEvent(new Event("action-items-changed"));
    }
  }

  const anySelected = BANKS.some((b) => selectedMonths[b.key].size > 0);
  const hasWarning = !hasError && (output ?? "").includes("WARNING:");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Import statements"
        description="1. Upload each month’s PDF  ·  2. Select the months to import  ·  3. Run the import  ·  4. Check the statements add up"
      />

      {/* Year */}
      <div className="flex items-center gap-3">
        <label htmlFor="import-year" className="text-sm font-medium text-gray-800">
          Year
        </label>
        <select
          id="import-year"
          value={year}
          onChange={(e) => {
            setYear(e.target.value);
            setSelectedMonths(emptyMonthSets());
          }}
          disabled={busy}
          className="rounded-sm border border-gray-300 bg-white px-3 py-1.5 text-sm focus:outline-hidden focus:ring-2 focus:ring-blue-400 disabled:bg-gray-100"
        >
          {yearOptions.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        {loadingFiles && (
          <span role="status" className="text-xs text-gray-600 animate-pulse">
            Loading statements…
          </span>
        )}
      </div>

      {/* Bank sections */}
      <div className="space-y-3">
        {BANKS.map(({ key, label }) => {
          const selected = selectedMonths[key];
          const available = availableFiles[key];
          const allChecked = available.size > 0 ? [...available].every((m) => selected.has(m)) : selected.size === MONTHS.length;
          const someChecked = selected.size > 0 && !allChecked;

          return (
            <div key={key} className="border border-gray-200 rounded-lg p-4 bg-white">
              {/* Bank header */}
              <div className="flex items-center gap-2 mb-3 flex-wrap">
                <input
                  type="checkbox"
                  id={`bank-${key}`}
                  checked={allChecked}
                  ref={(el) => { if (el) el.indeterminate = someChecked; }}
                  onChange={(e) => toggleBank(key, e.target.checked)}
                  disabled={busy || available.size === 0}
                  title={available.size === 0 ? "No statements uploaded for this year yet" : "Select every month that has a statement"}
                  className="w-4 h-4 accent-blue-600"
                />
                <label
                  htmlFor={`bank-${key}`}
                  className="text-sm font-semibold text-gray-700 cursor-pointer select-none"
                >
                  {label}
                </label>
                {selected.size > 0 && (
                  <span className="text-xs text-gray-600">({selected.size} selected)</span>
                )}
                {available.size > 0 && (
                  <>
                    <span className="text-xs text-gray-300">·</span>
                    <span className="text-xs text-gray-600">
                      {available.size} file{available.size !== 1 ? "s" : ""} available
                    </span>
                    <button
                      onClick={() => selectAvailable(key)}
                      disabled={busy}
                      className="text-xs font-medium text-blue-700 hover:underline disabled:text-gray-400"
                    >
                      Select available
                    </button>
                  </>
                )}
              </div>

              {/* Month grid: 6 columns × 2 rows */}
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {MONTHS.map((month) => {
                  const isAvailable = available.has(month);
                  const isUploading = !!uploading[`${key}-${month}`];
                  const isSelected = selected.has(month);

                  return (
                    <div
                      key={month}
                      className={`border rounded p-2 text-xs flex flex-col gap-1.5 ${
                        isAvailable
                          ? "border-green-200 bg-green-50"
                          : "border-gray-100 bg-gray-50"
                      }`}
                    >
                      {/* Checkbox + month label */}
                      <label className="flex items-center gap-1 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleMonth(key, month)}
                          disabled={busy}
                          className="w-3 h-3 accent-blue-600 shrink-0"
                        />
                        <span className="font-medium text-gray-700">{MONTH_LABELS[month]}</span>
                      </label>

                      {/* Status + action buttons */}
                      <div className="flex items-center gap-1">
                        {isAvailable ? (
                          <span className="leading-none font-medium text-green-800">
                            <span aria-hidden>● </span>PDF
                          </span>
                        ) : (
                          <span className="leading-none text-gray-600">No file</span>
                        )}

                        {/* Upload */}
                        <label
                          title={`Upload ${label} ${MONTH_LABELS[month]} statement`}
                          className={`ml-auto cursor-pointer rounded-sm p-0.5 focus-within:ring-2 focus-within:ring-blue-400 ${
                            isUploading ? "opacity-50 pointer-events-none" : "text-gray-600 hover:text-blue-700"
                          }`}
                        >
                          <span className="sr-only">{`${isAvailable ? "Replace" : "Upload"} ${label} ${MONTH_LABELS[month]} statement`}</span>
                          <input
                            type="file"
                            accept=".pdf"
                            className="sr-only"
                            disabled={busy || isUploading}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleUpload(key, month, file);
                              e.currentTarget.value = "";
                            }}
                          />
                          {isUploading ? (
                            <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                            </svg>
                          ) : (
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                            </svg>
                          )}
                        </label>

                        {/* View / Download (only when file exists) */}
                        {isAvailable && (
                          <>
                            <a
                              href={`/api/statements/${key}/${year}/${month}?view=1`}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`View ${label} ${MONTH_LABELS[month]} statement`}
                              aria-label={`View ${label} ${MONTH_LABELS[month]} statement`}
                              className="text-gray-600 hover:text-blue-700"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.477 0 8.268 2.943 9.542 7-1.274 4.057-5.065 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                              </svg>
                            </a>
                            <a
                              href={`/api/statements/${key}/${year}/${month}`}
                              download
                              title={`Download ${label} ${MONTH_LABELS[month]} statement`}
                              aria-label={`Download ${label} ${MONTH_LABELS[month]} statement`}
                              className="text-gray-600 hover:text-blue-700"
                            >
                              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                              </svg>
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Run and check buttons */}
      <div className="flex items-center gap-3">
        <button
          onClick={handleRun}
          disabled={busy || !anySelected || !year.trim()}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white text-sm font-medium px-5 py-2 rounded-sm transition-colors"
        >
          {running && (
            <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
            </svg>
          )}
          {running ? "Importing…" : "Run import"}
        </button>
        <button
          onClick={handleCheck}
          disabled={busy || !/^\d{4}$/.test(year)}
          title="Compare every uploaded statement of the year with its printed totals and with the app"
          className="border border-blue-600 text-blue-700 hover:bg-blue-50 disabled:border-gray-300 disabled:text-gray-400 disabled:cursor-not-allowed text-sm font-medium px-5 py-2 rounded-sm transition-colors"
        >
          {checking ? "Checking…" : "Check statements"}
        </button>
      </div>

      {/* Streaming output */}
      {output !== null && (
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-gray-700">Output</span>
            {!busy && (
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                  hasError
                    ? "bg-red-100 text-red-700"
                    : hasWarning
                      ? "bg-amber-100 text-amber-800"
                      : "bg-green-100 text-green-700"
                }`}
              >
                {hasError
                  ? "Completed with errors"
                  : hasWarning
                    ? "Completed: needs follow-up (see Action Items)"
                    : "Completed"}
              </span>
            )}
            {busy && <span className="text-xs text-gray-600 animate-pulse">live</span>}
            {!busy && lastRun && (
              <span className="ml-auto flex flex-wrap gap-3 text-xs font-medium">
                {lastRun.kind === "run" && (
                  <Link href={`/expenses?date_from=${lastRun.from}&date_to=${lastRun.to}`} className="text-blue-700 hover:underline">
                    Review the imported months →
                  </Link>
                )}
                {(hasWarning || hasError) && (
                  <Link href="/#actions" className="text-blue-700 hover:underline">
                    Open Action Items →
                  </Link>
                )}
              </span>
            )}
          </div>
          <pre
            ref={outputRef}
            className={`text-xs font-mono p-4 rounded border overflow-auto max-h-128 whitespace-pre-wrap wrap-break-word ${
              hasError
                ? "border-red-300 bg-red-50 text-red-900"
                : "border-gray-200 bg-gray-50 text-gray-800"
            }`}
          >
            {output || " "}
          </pre>
        </div>
      )}
    </div>
  );
}
