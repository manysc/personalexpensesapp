"use client";

import { LoadingState } from "@/components/ui/States";
import { formatDate, formatMoney, formatMonth } from "@/lib/format";
import Link from "next/link";
import { ChartCard } from "./ChartCard";

export interface CommentedExpense {
  id: number;
  date: string;
  description: string;
  category: string | null;
  comments: string;
  debit: number | null;
  credit: number | null;
  property_id: number | null;
}

/** Your notes on expenses in the period, grouped by month; each opens its expense. */
export default function CommentsList({ comments, loading }: { comments: CommentedExpense[]; loading: boolean }) {
  const groups = new Map<string, CommentedExpense[]>();
  for (const c of comments) {
    const key = c.date.slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
  }
  const ordered = [...groups.entries()].sort(([a], [b]) => b.localeCompare(a));

  return (
    <ChartCard title="Your notes" subtitle="Expenses you commented on in this period">
      {loading && comments.length === 0 ? (
        <LoadingState className="py-6" />
      ) : ordered.length === 0 ? (
        <p className="text-sm text-gray-600">No comments in this period. Add one from an expense’s page.</p>
      ) : (
        <div className={`space-y-5 ${loading ? "opacity-60" : ""}`}>
          {ordered.map(([month, items]) => (
            <div key={month}>
              <h3 className="mb-1 border-b border-gray-100 pb-1 text-sm font-medium text-gray-700">{formatMonth(month)}</h3>
              <ul className="divide-y divide-gray-100">
                {items.map((c) => {
                  const received = c.credit != null && c.credit > 0 && (c.debit == null || c.credit > c.debit);
                  const amount = received ? c.credit : c.debit;
                  return (
                    <li key={c.id}>
                      <Link href={`/expenses/${c.id}`} className="block rounded-sm px-1 py-2 hover:bg-gray-50 focus:outline-hidden focus:ring-2 focus:ring-blue-400">
                        <span className="flex items-center justify-between gap-4">
                          <span className="truncate text-sm font-medium text-gray-900">{c.description}</span>
                          <span className="flex shrink-0 items-center gap-3">
                            {amount != null && amount > 0 && (
                              <span className={`text-sm font-semibold tabular-nums ${received ? "text-green-800" : "text-gray-900"}`}>
                                {received ? "+" : ""}
                                {formatMoney(amount)}
                              </span>
                            )}
                            <span className="text-xs text-gray-600">{formatDate(c.date)}</span>
                          </span>
                        </span>
                        {c.category && <span className="text-xs text-gray-600">{c.category}</span>}
                        <span className="mt-0.5 block text-sm text-gray-800">{c.comments}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </ChartCard>
  );
}
