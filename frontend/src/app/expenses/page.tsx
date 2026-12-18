"use client";

import AddExpenseModal from "@/components/AddExpenseModal";
import BulkEditBar from "@/components/BulkEditBar";
import ExpensesTable from "@/components/ExpensesTable";
import FilterBar from "@/components/FilterBar";
import Pagination from "@/components/Pagination";
import Button from "@/components/ui/Button";
import { ErrorState, LoadingState, PageHeader } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { activeFilters, filtersFromParams, filtersToParams } from "@/lib/expenseFilters";
import { formatDate, formatMoney } from "@/lib/format";
import { useAliasMap } from "@/lib/lookups";
import type { CoverageResponse, Expense, ExpenseFilters, ExpenseListResponse, ExpenseSort } from "@/types/expense";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";

const PAGE_SIZE = 25;

// useSearchParams() makes the page render on the client only; without a Suspense
// boundary around it, `next build` fails while prerendering /expenses.
export default function ExpensesPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <ExpensesPageContent />
    </Suspense>
  );
}

function ExpensesPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const toast = useToast();
  const filtersFromUrl: ExpenseFilters = filtersFromParams(new URLSearchParams(searchParams.toString()));
  const pageFromUrl = parseInt(searchParams.get("page") ?? "0", 10);

  const [appliedFilters, setAppliedFilters] =
    useState<ExpenseFilters>(filtersFromUrl);
  const [page, setPage] = useState(pageFromUrl);
  const [data, setData] = useState<ExpenseListResponse | null>(null);
  // The last request that finished, and its error. While it isn't the current request
  // (filters, page or reloadKey changed), the list is loading and the old rows stay visible.
  const [settled, setSettled] = useState<{ key: string; error: string | null } | null>(null);
  const propertyMap = useAliasMap("rental-properties");
  const vehicleMap = useAliasMap("vehicles");
  const [years, setYears] = useState<string[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [reloadKey, setReloadKey] = useState(0);
  const [exporting, setExporting] = useState(false);

  const params = filtersToParams(appliedFilters);
  params.set("limit", String(PAGE_SIZE));
  params.set("offset", String(page * PAGE_SIZE));
  const query = params.toString();
  const requestKey = `${query}#${reloadKey}`;
  const loading = settled?.key !== requestKey;
  const error = loading ? null : settled.error;

  // Restore scroll position when returning from an expense detail page
  useEffect(() => {
    if (!loading && data) {
      const saved = sessionStorage.getItem("expenses-scroll");
      if (saved !== null) {
        sessionStorage.removeItem("expenses-scroll");
        const y = parseInt(saved, 10);
        requestAnimationFrame(() => window.scrollTo(0, y));
      }
    }
  }, [loading, data]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/expenses/coverage")
      .then((r) => (r.ok ? (r.json() as Promise<CoverageResponse>) : null))
      .then((c) => {
        if (!cancelled && c) setYears(c.years.map((y) => y.year).reverse());
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetch(`/api/expenses?${query}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Error ${res.status}: ${res.statusText}`);
        return res.json() as Promise<ExpenseListResponse>;
      })
      .then((json) => {
        if (!cancelled) {
          setData(json);
          setSettled({ key: requestKey, error: null });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setSettled({
            key: requestKey,
            error: err instanceof Error ? err.message : "Failed to load expenses",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [query, requestKey]);

  const pushUrl = useCallback(
    (filters: ExpenseFilters, p: number) => {
      const params = filtersToParams(filters);
      if (p > 0) params.set("page", String(p));
      const qs = params.toString();
      router.replace(qs ? `/expenses?${qs}` : "/expenses", { scroll: false });
    },
    [router]
  );

  const handleApply = useCallback(
    (filters: ExpenseFilters) => {
      setAppliedFilters(filters);
      setPage(0);
      setSelectedIds(new Set());
      pushUrl(filters, 0);
    },
    [pushUrl]
  );

  const handleSortChange = useCallback(
    (sort: ExpenseSort, order: "asc" | "desc") => handleApply({ ...appliedFilters, sort, order }),
    [appliedFilters, handleApply]
  );

  const handlePageChange = useCallback(
    (p: number) => {
      setPage(p);
      pushUrl(appliedFilters, p);
    },
    [appliedFilters, pushUrl]
  );

  const handleExportPdf = useCallback(async () => {
    setExporting(true);
    try {
      const params = filtersToParams(appliedFilters);
      params.set("limit", "10000");
      params.set("offset", "0");

      const res = await fetch(`/api/expenses?${params.toString()}`);
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const json = (await res.json()) as ExpenseListResponse;

      const { default: jsPDF } = await import("jspdf");
      const { default: autoTable } = await import("jspdf-autotable");

      const doc = new jsPDF({ orientation: "landscape" });

      const title = "Expenses";
      const subtitle = activeFilters(appliedFilters, propertyMap, vehicleMap)
        .map((f) => f.label)
        .join("  |  ");

      doc.setFontSize(14);
      doc.text(title, 14, 15);
      if (subtitle) {
        doc.setFontSize(9);
        doc.setTextColor(100);
        doc.text(subtitle, 14, 22);
        doc.setTextColor(0);
      }

      const fmt = (v: number | null) => (v === null ? "" : formatMoney(Number(v)));

      autoTable(doc, {
        startY: subtitle ? 27 : 20,
        head: [["Date", "Bank", "Description", "Debit", "Credit", "Category", "Property", "Vehicle", "Comments"]],
        body: (json.items as Expense[]).map((e) => [
          formatDate(e.date),
          e.bank,
          e.description,
          fmt(e.debit),
          fmt(e.credit),
          e.category ?? "",
          e.property_id !== null ? (propertyMap[e.property_id] ?? String(e.property_id)) : "",
          e.vehicle_id !== null ? (vehicleMap[e.vehicle_id] ?? String(e.vehicle_id)) : "",
          e.comments ?? "",
        ]),
        styles: { fontSize: 8, cellPadding: 2 },
        headStyles: { fillColor: [37, 99, 235] },
        columnStyles: {
          3: { halign: "right" },
          4: { halign: "right" },
        },
        didDrawPage: (data) => {
          const pageCount = (doc as unknown as { internal: { getNumberOfPages: () => number } }).internal.getNumberOfPages();
          doc.setFontSize(8);
          doc.setTextColor(150);
          doc.text(
            `Page ${data.pageNumber} of ${pageCount}  •  ${json.total} expenses`,
            doc.internal.pageSize.getWidth() / 2,
            doc.internal.pageSize.getHeight() - 8,
            { align: "center" }
          );
          doc.setTextColor(0);
        },
      });

      const dateStr = new Date().toISOString().slice(0, 10);
      doc.save(`expenses-${dateStr}.pdf`);
      toast.success(`Exported ${json.total} expense${json.total === 1 ? "" : "s"} to PDF.`);
    } catch (err) {
      console.error("PDF export failed", err);
      toast.error("The PDF export failed. Try again, or narrow the filters.");
    } finally {
      setExporting(false);
    }
  }, [appliedFilters, propertyMap, vehicleMap, toast]);

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;
  const chips = activeFilters(appliedFilters, propertyMap, vehicleMap);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Expenses"
        description="Every transaction from your statements, plus cash entries."
        actions={
          <Button variant="primary" onClick={() => setShowAddModal(true)}>
            + Add cash expense
          </Button>
        }
      />
      {/* Remounts when filters change from outside the form (a removed chip, a sort), so the form shows them. */}
      <FilterBar
        key={filtersToParams(appliedFilters).toString()}
        onApply={handleApply}
        initialValues={appliedFilters}
        onExportPdf={handleExportPdf}
        exporting={exporting}
        years={years}
      />

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
          <span className="text-xs font-medium text-gray-700">Filtered by</span>
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => handleApply(chip.without(appliedFilters))}
              className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-900 hover:border-blue-400"
              aria-label={`Remove filter: ${chip.label}`}
            >
              {chip.label}
              <span aria-hidden>×</span>
            </button>
          ))}
        </div>
      )}

      {error && <ErrorState message={`Couldn’t load expenses (${error}).`} onRetry={() => setReloadKey((k) => k + 1)} />}

      {loading && !data ? (
        <LoadingState />
      ) : data ? (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-700" aria-live="polite">
              {data.total === 0
                ? "No expenses found"
                : `Showing ${data.offset + 1}–${data.offset + data.items.length} of ${data.total.toLocaleString("en-US")} expenses`}
            </p>
          </div>
          <BulkEditBar
            selectedIds={selectedIds}
            onClear={() => setSelectedIds(new Set())}
            onApplied={() => {
              setSelectedIds(new Set());
              setReloadKey((k) => k + 1);
            }}
          />
          <ExpensesTable
            items={data.items}
            loading={loading}
            propertyMap={propertyMap}
            vehicleMap={vehicleMap}
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            sort={appliedFilters.sort}
            order={appliedFilters.order}
            onSortChange={handleSortChange}
          />
          {totalPages > 1 && (
            <Pagination
              page={page}
              totalPages={totalPages}
              onPageChange={handlePageChange}
            />
          )}
        </>
      ) : null}

      {showAddModal && (
        <AddExpenseModal
          onClose={() => setShowAddModal(false)}
          onSuccess={(created) => {
            setShowAddModal(false);
            router.push(`/expenses/${created.id}`);
          }}
        />
      )}
    </div>
  );
}
