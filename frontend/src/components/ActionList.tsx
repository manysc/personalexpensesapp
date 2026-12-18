"use client";

import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { ErrorState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { monthBounds } from "@/lib/period";
import type { ActionItem } from "@/types/expense";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

const TYPE_LABELS: Record<ActionItem["type"], string> = {
  rent_unpaid: "Rent",
  utility_changed: "Utility",
  statement_unverified: "Statement",
  statement_not_stored: "Not in app",
  statement_not_imported: "Not imported",
};

const TYPE_STYLES: Record<ActionItem["type"], string> = {
  rent_unpaid: "bg-red-50 text-red-900 border-red-200",
  utility_changed: "bg-amber-50 text-amber-900 border-amber-200",
  statement_unverified: "bg-orange-50 text-orange-900 border-orange-200",
  statement_not_stored: "bg-sky-50 text-sky-900 border-sky-200",
  statement_not_imported: "bg-sky-50 text-sky-900 border-sky-200",
};

const FALLBACK_STYLE = "bg-gray-50 text-gray-800 border-gray-200";

interface Action {
  label: string;
  title: string;
  run: (id: number) => Promise<Response>;
  done: string;
  /** Asks first, with this explanation. */
  confirm?: string;
}

const resolve = (id: number) => fetch(`/api/expenses/action-items/${id}/resolve`, { method: "POST" });
const load = (id: number) => fetch(`/api/expenses/action-items/${id}/load`, { method: "POST" });

// What can be done about each kind of item. Resolving a "not in app" item keeps that
// transaction out of the app: later imports leave it out too.
const ACTIONS: Partial<Record<ActionItem["type"], Action[]>> = {
  statement_not_stored: [
    { label: "Load", title: "Add this transaction to the app", run: load, done: "Transaction loaded." },
    {
      label: "Keep out",
      title: "It was removed on purpose: leave it out, also on future imports",
      run: resolve,
      done: "Kept out. Future imports will leave this transaction out.",
      confirm:
        "This transaction is on the statement but not in the app. Keeping it out means you removed it on purpose: future imports will skip it too. Use “Load” instead if it should be in the app.",
    },
  ],
  statement_not_imported: [
    { label: "Load all", title: "Add these transactions to the app", run: load, done: "Transactions loaded." },
    { label: "Dismiss", title: "Hide this notification", run: resolve, done: "Dismissed." },
  ],
};

const DEFAULT_ACTIONS: Action[] = [{ label: "Resolve", title: "Mark as done", run: resolve, done: "Marked as done." }];

/** Where to look into an item, when there's a place. */
function detailLink(item: ActionItem): { href: string; label: string } | null {
  if (item.type === "statement_unverified") return { href: "/import", label: "Open Import" };
  if (!/^\d{4}-\d{2}$/.test(item.month)) return null;
  const { from, to } = monthBounds(item.month);
  if (item.type === "rent_unpaid" && item.property_id != null) {
    return { href: `/expenses?property_id=${item.property_id}&date_from=${from}&date_to=${to}`, label: "See the month" };
  }
  if (item.type === "utility_changed") {
    return { href: `/expenses?category=Utilities&date_from=${from}&date_to=${to}`, label: "See utilities" };
  }
  return null;
}

interface Props {
  /** Limits the list to the items one page is about (e.g. only unpaid rent on Business). */
  include?: (item: ActionItem) => boolean;
  /** Reports the (filtered) open items whenever they load. */
  onItems?: (items: ActionItem[]) => void;
}

export default function ActionList({ include, onItems }: Props = {}) {
  const toast = useToast();
  const [allItems, setItems] = useState<ActionItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState<{ item: ActionItem; action: Action } | null>(null);
  const items = include ? allItems.filter(include) : allItems;

  // State changes only when the response arrives, so the mount effect can call it directly.
  const refresh = useCallback(
    () =>
      fetch("/api/expenses/action-items")
        .then((res) => {
          if (!res.ok) throw new Error(`Error ${res.status}: ${res.statusText}`);
          return res.json() as Promise<ActionItem[]>;
        })
        .then((json) => {
          setItems(json);
          setError(null);
        })
        .catch((err: unknown) => setError(err instanceof Error ? err.message : "Failed to load"))
        .finally(() => setLoaded(true)),
    []
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (loaded && !error) onItems?.(items);
    // `items` is derived each render; report when the underlying list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allItems, loaded, error]);

  async function run(item: ActionItem, action: Action) {
    setBusyIds((prev) => new Set(prev).add(item.id));
    try {
      const res = await action.run(item.id);
      if (!res.ok) throw new Error(`Error ${res.status}: ${res.statusText}`);
      toast.success(action.done);
      // Loading can settle other items of the same statement too, so re-read the list.
      await refresh();
      window.dispatchEvent(new Event("action-items-changed"));
    } catch (err) {
      toast.error(`“${action.label}” didn’t work${err instanceof Error ? ` (${err.message})` : ""}. Try again.`);
      throw err;
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  }

  if (!loaded) return null;
  if (error) return <ErrorState message={`Couldn’t load action items (${error}). They may still need attention.`} onRetry={refresh} />;

  if (items.length === 0) {
    return (
      <p id="actions" className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700 shadow-xs print:hidden">
        <span aria-hidden className="font-bold text-green-700">
          ✓
        </span>
        All clear: no action items.
      </p>
    );
  }

  return (
    <section id="actions" aria-labelledby="actions-title" className="rounded-lg border border-gray-200 bg-white p-4 shadow-xs print:hidden">
      <h2 id="actions-title" className="mb-3 text-sm font-semibold text-gray-900">
        Action items <span className="ml-1 text-xs font-normal text-gray-600">({items.length})</span>
      </h2>
      <ul className="space-y-2">
        {items.map((item) => {
          const link = detailLink(item);
          return (
            <li
              key={item.id}
              className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md border px-3 py-2 text-sm ${TYPE_STYLES[item.type] ?? FALLBACK_STYLE}`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-xs font-semibold">{TYPE_LABELS[item.type] ?? item.type}</span>
                <span className="min-w-0">{item.message}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {link && (
                  <Link href={link.href} className="text-xs font-medium underline underline-offset-2 hover:opacity-75">
                    {link.label}
                  </Link>
                )}
                {(ACTIONS[item.type] ?? DEFAULT_ACTIONS).map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    title={action.title}
                    onClick={() => (action.confirm ? setConfirming({ item, action }) : run(item, action).catch(() => {}))}
                    disabled={busyIds.has(item.id)}
                    className="rounded-sm border border-current bg-white/40 px-2 py-1 text-xs font-medium hover:bg-white/80 disabled:opacity-50"
                  >
                    {busyIds.has(item.id) ? "Working…" : action.label}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={confirming !== null}
        title={`${confirming?.action.label ?? ""}?`}
        message={
          <>
            <p className="font-medium text-gray-900">{confirming?.item.message}</p>
            <p className="mt-2">{confirming?.action.confirm}</p>
          </>
        }
        confirmLabel={confirming?.action.label ?? "Confirm"}
        onCancel={() => setConfirming(null)}
        onConfirm={async () => {
          await run(confirming!.item, confirming!.action);
          setConfirming(null);
        }}
      />
    </section>
  );
}
