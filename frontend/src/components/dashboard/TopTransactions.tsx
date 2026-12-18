"use client";

import { ErrorState, LoadingState } from "@/components/ui/States";
import { isBusiness, type DashboardScope } from "@/lib/dashboard";
import { formatDate, formatMoney, netAmount } from "@/lib/format";
import type { Expense, ExpenseListResponse } from "@/types/expense";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChartCard } from "./ChartCard";

interface Props {
  scope: DashboardScope;
  from: string;
  to: string;
}

/** The five largest charges of the period (home: spending categories; business: property costs). */
export default function TopTransactions({ scope, from, to }: Props) {
  const key = `${scope}|${from}|${to}`;
  const [settled, setSettled] = useState<{ key: string; items: Expense[]; error: string | null } | null>(null);
  const loading = settled?.key !== key;

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ date_from: from, date_to: to, sort: "amount", order: "desc", limit: "60" });
    if (scope === "home") params.set("kind", "expense");
    fetch(`/api/expenses?${params}`)
      .then((r) => {
        if (!r.ok) throw new Error(`Error ${r.status}`);
        return r.json() as Promise<ExpenseListResponse>;
      })
      .then((data) => {
        if (cancelled) return;
        const items = data.items.filter((e) => isBusiness(e.category, e.property_id != null) === (scope === "business") && netAmount(e.debit, e.credit) > 0).slice(0, 5);
        setSettled({ key, items, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) setSettled({ key, items: [], error: err instanceof Error ? err.message : "Failed to load" });
      });
    return () => {
      cancelled = true;
    };
  }, [key, scope, from, to]);

  const params = new URLSearchParams({ date_from: from, date_to: to, sort: "amount", order: "desc" });
  if (scope === "home") params.set("kind", "expense");

  return (
    <ChartCard
      title={scope === "business" ? "Largest property costs" : "Largest purchases"}
      subtitle="The five biggest charges in this period"
      actions={
        <Link href={`/expenses?${params}`} className="text-sm font-medium text-blue-700 hover:underline">
          See all, largest first →
        </Link>
      }
    >
      {loading && !settled ? (
        <LoadingState className="py-6" />
      ) : settled?.error ? (
        <ErrorState message={`Couldn’t load transactions (${settled.error}).`} />
      ) : settled && settled.items.length === 0 ? (
        <p className="py-6 text-center text-sm text-gray-600">No charges in this period.</p>
      ) : (
        <ol className={`divide-y divide-gray-100 ${loading ? "opacity-60" : ""}`}>
          {settled?.items.map((e) => (
            <li key={e.id}>
              <Link href={`/expenses/${e.id}`} className="flex items-center justify-between gap-4 rounded-sm px-1 py-2 hover:bg-gray-50 focus:outline-hidden focus:ring-2 focus:ring-blue-400">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-gray-900">{e.description}</span>
                  <span className="block text-xs text-gray-600">
                    {formatDate(e.date)} · {e.category ?? "Uncategorized"} · {e.bank}
                    {e.amortize_months && e.amortize_months > 1 ? ` · spread over ${e.amortize_months} months` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold text-gray-900 tabular-nums">{formatMoney(netAmount(e.debit, e.credit))}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </ChartCard>
  );
}
