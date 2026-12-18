"use client";

import AddExpenseModal from "@/components/AddExpenseModal";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { isUncategorized } from "@/lib/expenseFilters";
import { useLookup } from "@/lib/lookups";
import type { Expense } from "@/types/expense";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface Props {
  expense: Expense;
  staticFields: { label: string; value: string }[];
}

const inputClass =
  "w-full rounded-sm border border-gray-300 px-2 py-1 text-sm focus:border-blue-500 focus:outline-hidden focus:ring-1 focus:ring-blue-500 disabled:opacity-50";

const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function formatAmount(value: number | null): string {
  if (value === null) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value);
}

function formatAmortizationSummary(
  months: number | null,
  startDate: string,
  debit: number | null,
  credit: number | null
): string | null {
  if (!months || months <= 1 || !startDate) return null;
  const [yearStr, monthStr] = startDate.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr) - 1; // 0-indexed
  if (Number.isNaN(year) || Number.isNaN(month)) return null;

  const endIndex = month + months - 1;
  const endYear = year + Math.floor(endIndex / 12);
  const endMonth = endIndex % 12;

  const net = (debit ?? 0) - (credit ?? 0);
  const monthly = net / months;

  const startLabel = `${MONTH_LABELS[month]} ${year}`;
  const endLabel = `${MONTH_LABELS[endMonth]} ${endYear}`;

  return `${months} months, ${startLabel} – ${endLabel} (~$${monthly.toFixed(2)}/mo)`;
}

/** The merchant-ish start of a description, to search for the same payee. */
function similarText(description: string): string {
  const words = description.replace(/\s+\(\d+\)$/, "").split(/\s+/).filter(Boolean);
  return words.slice(0, Math.min(2, words.length)).join(" ");
}

export default function ExpenseDetailCard({ expense, staticFields }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRemoveReceipt, setConfirmRemoveReceipt] = useState(false);
  const [overridden, setOverridden] = useState(expense.overridden);
  const isCash = expense.bank === "cash";

  // Committed values (shown in view mode)
  const [debit, setDebit] = useState<number | null>(expense.debit);
  const [credit, setCredit] = useState<number | null>(expense.credit);
  const [category, setCategory] = useState(expense.category ?? "");
  const [propertyId, setPropertyId] = useState<number | null>(expense.property_id);
  const [vehicleId, setVehicleId] = useState<number | null>(expense.vehicle_id);
  const [comments, setComments] = useState(expense.comments ?? "");
  const [balancedDate, setBalancedDate] = useState(expense.balanced_date ?? "");
  const [amortizeMonths, setAmortizeMonths] = useState<number | null>(expense.amortize_months);
  const [amortizeStartDate, setAmortizeStartDate] = useState(expense.amortize_start_date ?? "");

  // Draft values (used while editing)
  const [draftDebit, setDraftDebit] = useState<string>(expense.debit != null ? String(expense.debit) : "");
  const [draftCredit, setDraftCredit] = useState<string>(expense.credit != null ? String(expense.credit) : "");
  const [draftCategory, setDraftCategory] = useState(category);
  const [draftPropertyId, setDraftPropertyId] = useState<string>(
    expense.property_id != null ? String(expense.property_id) : ""
  );
  const [draftVehicleId, setDraftVehicleId] = useState<string>(
    expense.vehicle_id != null ? String(expense.vehicle_id) : ""
  );
  const [draftComments, setDraftComments] = useState(comments);
  const [draftBalancedDate, setDraftBalancedDate] = useState(expense.balanced_date ?? "");
  const [draftAmortizeMonths, setDraftAmortizeMonths] = useState<string>(
    expense.amortize_months != null ? String(expense.amortize_months) : ""
  );
  const [draftAmortizeStartDate, setDraftAmortizeStartDate] = useState(expense.amortize_start_date ?? "");

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Receipt
  const [receiptFilename, setReceiptFilename] = useState<string | null>(expense.receipt_filename ?? null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);

  const categories = useLookup("categories").map((c) => c.name);
  const properties = useLookup("rental-properties");
  const vehicles = useLookup("vehicles");

  function handleEdit() {
    setDraftDebit(debit != null ? String(debit) : "");
    setDraftCredit(credit != null ? String(credit) : "");
    setDraftCategory(category);
    setDraftPropertyId(propertyId != null ? String(propertyId) : "");
    setDraftVehicleId(vehicleId != null ? String(vehicleId) : "");
    setDraftComments(comments);
    setDraftBalancedDate(balancedDate);
    setDraftAmortizeMonths(amortizeMonths != null ? String(amortizeMonths) : "");
    setDraftAmortizeStartDate(amortizeStartDate);
    setError(null);
    setEditing(true);
  }

  function handleCancel() {
    setError(null);
    setEditing(false);
  }

  async function handleDelete() {
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/expenses/${expense.id}`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) throw new Error(`Error ${res.status}: ${res.statusText}`);
      toast.success(`Deleted “${expense.description}”.`);
      router.push("/expenses");
    } catch (err) {
      setDeleting(false);
      throw err;
    }
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        category: draftCategory || null,
        property_id: draftPropertyId ? Number(draftPropertyId) : null,
        vehicle_id: draftVehicleId ? Number(draftVehicleId) : null,
        comments: draftComments || null,
        balanced_date: draftBalancedDate || null,
        amortize_months: draftAmortizeMonths ? Number(draftAmortizeMonths) : null,
        amortize_start_date: draftAmortizeMonths ? draftAmortizeStartDate || null : null,
      };
      if (isCash) {
        body.debit = draftDebit ? Number(draftDebit) : null;
        body.credit = draftCredit ? Number(draftCredit) : null;
      }
      const res = await fetch(`/api/expenses/${expense.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`Error ${res.status}: ${res.statusText}`);
      const updated: Expense = await res.json();
      setDebit(updated.debit);
      setCredit(updated.credit);
      setCategory(updated.category ?? "");
      setPropertyId(updated.property_id);
      setVehicleId(updated.vehicle_id);
      setComments(updated.comments ?? "");
      setBalancedDate(updated.balanced_date ?? "");
      setAmortizeMonths(updated.amortize_months);
      setAmortizeStartDate(updated.amortize_start_date ?? "");
      setOverridden(updated.overridden);
      setEditing(false);
      toast.success("Saved. This expense is now marked as edited, so imports won’t change it.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  async function handleReceiptUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingReceipt(true);
    setReceiptError(null);
    try {
      const formData = new FormData();
      formData.append("receipt", file);
      const res = await fetch(`/api/expenses/${expense.id}/receipt`, {
        method: "POST",
        body: formData,
      });
      if (!res.ok) throw new Error(`Error ${res.status}: ${res.statusText}`);
      const updated: Expense = await res.json();
      setReceiptFilename(updated.receipt_filename ?? null);
      toast.success("Receipt attached.");
    } catch (err) {
      setReceiptError(err instanceof Error ? err.message : "Failed to upload receipt");
    } finally {
      setUploadingReceipt(false);
      e.target.value = "";
    }
  }

  async function handleReceiptDelete() {
    setConfirmRemoveReceipt(false);
    setUploadingReceipt(true);
    setReceiptError(null);
    try {
      const res = await fetch(`/api/expenses/${expense.id}/receipt`, { method: "DELETE" });
      if (!res.ok && res.status !== 204) throw new Error(`Error ${res.status}: ${res.statusText}`);
      setReceiptFilename(null);
      toast.success("Receipt removed.");
    } catch (err) {
      setReceiptError(err instanceof Error ? err.message : "Failed to remove receipt");
    } finally {
      setUploadingReceipt(false);
    }
  }

  const propertyAlias =
    properties.find((p) => p.id === propertyId)?.alias ?? null;
  const vehicleAlias =
    vehicles.find((v) => v.id === vehicleId)?.alias ?? null;

  return (
    <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
      {/* Header */}
      <div className="px-6 py-5 border-b border-gray-200">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-gray-900">Expense details</h1>
            <p className="mt-1 text-sm text-gray-600">ID #{expense.id}</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3">
            {overridden && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 16 16"
                  fill="currentColor"
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                >
                  <path d="M13.488 2.513a1.75 1.75 0 0 0-2.475 0L4.75 8.774a2.75 2.75 0 0 0-.596.892l-.79 2.232a.75.75 0 0 0 .95.95l2.233-.79a2.75 2.75 0 0 0 .89-.596l6.262-6.262a1.75 1.75 0 0 0 0-2.475Z" />
                </svg>
                Manually edited
              </span>
            )}
            <button
              onClick={() => setShowAddModal(true)}
              disabled={editing || deleting}
              className="rounded-sm border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
            >
              Add another
            </button>
            {!editing && (
              <button
                onClick={handleEdit}
                disabled={deleting}
                className="rounded-sm border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
              >
                Edit
              </button>
            )}
            {!editing && (
              <button
                onClick={() => setConfirmDelete(true)}
                disabled={deleting}
                className="rounded-sm border border-red-300 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Fields */}
      <dl className="divide-y divide-gray-100">
        {staticFields.map(({ label, value }) => (
          <div key={label} className="px-6 py-4 grid grid-cols-3 gap-4">
            <dt className="text-sm font-medium text-gray-600">{label}</dt>
            <dd className="text-sm text-gray-900 col-span-2 wrap-break-word">{value}</dd>
          </div>
        ))}

        {/* Debit */}
        <div className="px-6 py-4 grid grid-cols-3 gap-4 items-center">
          <dt className="text-sm font-medium text-gray-600">Debit</dt>
          <dd className="col-span-2">
            {editing && isCash ? (
              <input
                type="number"
                step="0.01"
                value={draftDebit}
                onChange={(e) => setDraftDebit(e.target.value)}
                className={inputClass}
                disabled={saving}
              />
            ) : (
              <span className="text-sm text-gray-900">
                {formatAmount(debit)}
                {editing && !isCash && (
                  <span className="ml-2 text-xs text-gray-600">From the bank statement; only cash entries can change amounts.</span>
                )}
              </span>
            )}
          </dd>
        </div>

        {/* Credit */}
        <div className="px-6 py-4 grid grid-cols-3 gap-4 items-center">
          <dt className="text-sm font-medium text-gray-600">Credit</dt>
          <dd className="col-span-2">
            {editing && isCash ? (
              <input
                type="number"
                step="0.01"
                value={draftCredit}
                onChange={(e) => setDraftCredit(e.target.value)}
                className={inputClass}
                disabled={saving}
              />
            ) : (
              <span className="text-sm text-gray-900">
                {formatAmount(credit)}
                {editing && !isCash && (
                  <span className="ml-2 text-xs text-gray-600">From the bank statement; only cash entries can change amounts.</span>
                )}
              </span>
            )}
          </dd>
        </div>

        {/* Category */}
        <div className="px-6 py-4 grid grid-cols-3 gap-4 items-center">
          <dt className="text-sm font-medium text-gray-600">Category</dt>
          <dd className="col-span-2">
            {editing ? (
              <select
                value={draftCategory}
                onChange={(e) => setDraftCategory(e.target.value)}
                className={inputClass}
                disabled={saving}
              >
                <option value="">— none —</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            ) : (
              <span className="flex flex-wrap items-center gap-2 text-sm text-gray-900">
                {isUncategorized(category || null) ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                    {category === "Other" ? "Other · uncategorized" : "Uncategorized"}
                  </span>
                ) : (
                  category
                )}
                <Link
                  href={`/expenses?description=${encodeURIComponent(similarText(expense.description))}`}
                  className="text-xs font-medium text-blue-700 hover:underline"
                >
                  Find similar transactions
                </Link>
              </span>
            )}
          </dd>
        </div>

        {/* Rental Property */}
        <div className="px-6 py-4 grid grid-cols-3 gap-4 items-center">
          <dt className="text-sm font-medium text-gray-600">Rental Property</dt>
          <dd className="col-span-2">
            {editing ? (
              <select
                value={draftPropertyId}
                onChange={(e) => setDraftPropertyId(e.target.value)}
                className={inputClass}
                disabled={saving}
              >
                <option value="">— none —</option>
                {properties.map((p) => (
                  <option key={p.id} value={String(p.id)}>{p.alias}</option>
                ))}
              </select>
            ) : propertyId != null ? (
              <span className="inline-block rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
                {propertyAlias ?? `#${propertyId}`}
              </span>
            ) : (
              <span className="text-sm text-gray-400">—</span>
            )}
          </dd>
        </div>

        {/* Vehicle */}
        <div className="px-6 py-4 grid grid-cols-3 gap-4 items-center">
          <dt className="text-sm font-medium text-gray-600">Vehicle</dt>
          <dd className="col-span-2">
            {editing ? (
              <select
                value={draftVehicleId}
                onChange={(e) => setDraftVehicleId(e.target.value)}
                className={inputClass}
                disabled={saving}
              >
                <option value="">— none —</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={String(v.id)}>{v.alias}</option>
                ))}
              </select>
            ) : vehicleId != null ? (
              <span className="inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                {vehicleAlias ?? `#${vehicleId}`}
              </span>
            ) : (
              <span className="text-sm text-gray-400">—</span>
            )}
          </dd>
        </div>

        {/* Comments */}
        <div className="px-6 py-4 grid grid-cols-3 gap-4 items-start">
          <dt className="text-sm font-medium text-gray-600">Comments</dt>
          <dd className="col-span-2">
            {editing ? (
              <textarea
                value={draftComments}
                onChange={(e) => setDraftComments(e.target.value)}
                rows={3}
                className={inputClass}
                placeholder="Add a comment…"
                disabled={saving}
              />
            ) : (
              <span className="text-sm text-gray-900 whitespace-pre-wrap">
                {comments || "—"}
              </span>
            )}
          </dd>
        </div>

        {/* Balanced Date */}
        <div className="px-6 py-4 grid grid-cols-3 gap-4 items-center">
          <dt className="text-sm font-medium text-gray-600">Balanced Date</dt>
          <dd className="col-span-2">
            {editing ? (
              <input
                type="date"
                value={draftBalancedDate}
                onChange={(e) => setDraftBalancedDate(e.target.value)}
                className={inputClass}
                disabled={saving}
              />
            ) : (
              <span className="text-sm text-gray-900">
                {balancedDate || "—"}
              </span>
            )}
          </dd>
        </div>

        {/* Amortization */}
        <div className="px-6 py-4 grid grid-cols-3 gap-4 items-center">
          <dt className="text-sm font-medium text-gray-600">Amortize</dt>
          <dd className="col-span-2">
            {editing ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={36}
                  value={draftAmortizeMonths}
                  onChange={(e) => setDraftAmortizeMonths(e.target.value)}
                  className={`${inputClass} w-24`}
                  placeholder="Months"
                  disabled={saving}
                />
                <span className="text-sm text-gray-500">months starting</span>
                <input
                  type="date"
                  value={draftAmortizeStartDate}
                  onChange={(e) => setDraftAmortizeStartDate(e.target.value)}
                  className={inputClass}
                  disabled={saving || !draftAmortizeMonths}
                />
              </div>
            ) : (
              <span className="text-sm text-gray-900">
                {formatAmortizationSummary(amortizeMonths, amortizeStartDate, expense.debit, expense.credit) ?? "—"}
              </span>
            )}
          </dd>
        </div>

        {/* Receipt */}
        <div className="px-6 py-4 grid grid-cols-3 gap-4 items-start">
          <dt className="text-sm font-medium text-gray-600">Receipt</dt>
          <dd className="col-span-2">
            {receiptFilename ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm text-gray-900 break-all">
                  {receiptFilename.replace(/^\d+_/, "")}
                </span>
                <a
                  href={`/api/expenses/${expense.id}/receipt?inline=true`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-blue-600 hover:underline"
                >
                  View
                </a>
                <a
                  href={`/api/expenses/${expense.id}/receipt`}
                  download
                  className="text-sm text-blue-600 hover:underline"
                >
                  Download
                </a>
                <label className="cursor-pointer text-sm text-gray-600 hover:underline disabled:opacity-50">
                  Replace
                  <input
                    type="file"
                    className="sr-only"
                    accept="image/*,.pdf"
                    onChange={handleReceiptUpload}
                    disabled={uploadingReceipt}
                  />
                </label>
                <button
                  onClick={() => setConfirmRemoveReceipt(true)}
                  disabled={uploadingReceipt}
                  className="text-sm text-red-600 hover:underline disabled:opacity-50"
                >
                  Remove
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <span className="text-sm text-gray-600">No receipt</span>
                <label className="cursor-pointer text-sm text-blue-600 hover:underline">
                  Upload
                  <input
                    type="file"
                    className="sr-only"
                    accept="image/*,.pdf"
                    onChange={handleReceiptUpload}
                    disabled={uploadingReceipt}
                  />
                </label>
              </div>
            )}
            {uploadingReceipt && (
              <p className="mt-1 text-xs text-gray-500">Uploading…</p>
            )}
            {receiptError && (
              <p className="mt-1 text-xs text-red-600">{receiptError}</p>
            )}
          </dd>
        </div>
      </dl>

      {/* Save / Cancel footer */}
      {editing && (
        <div className="flex items-center justify-end gap-3 border-t border-gray-200 px-6 py-4">
          {error && <p className="mr-auto text-sm text-red-600">{error}</p>}
          <button
            onClick={handleCancel}
            disabled={saving}
            className="rounded-sm border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="rounded-sm bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      )}

      {!editing && error && (
        <div className="border-t border-gray-200 px-6 py-3">
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this expense?"
        message={
          <p>
            “{expense.description}” will be removed. If it came from a statement, the next import or statement check will report it as
            “not in app”, where you can choose to keep it out. This can’t be undone.
          </p>
        }
        confirmLabel="Delete expense"
        destructive
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleDelete}
      />
      <ConfirmDialog
        open={confirmRemoveReceipt}
        title="Remove the receipt?"
        message={<p>The attached file will be deleted. This can’t be undone.</p>}
        confirmLabel="Remove receipt"
        destructive
        onCancel={() => setConfirmRemoveReceipt(false)}
        onConfirm={handleReceiptDelete}
      />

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
